// A small GitHub: the REST calls TeamFlow makes, on real Git repositories.
//   token "parity-token"       works          token "parity-token-other"  works, another account
//   any other token            401
//   a file containing PARITY_FAIL_BUILD       its Actions run fails
//   a Python file with an unclosed bracket     its Actions run fails, as compiling it does
//   a file containing PARITY_NO_RUN           no Actions run ever starts
const WORKFLOW = '.github/workflows/teamflow-verify.yml';
const ACCOUNTS = { 'parity-token': 'parity-owner', 'parity-token-other': 'other-owner' };

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const runId = (sha) => Number.parseInt(sha.slice(0, 8), 16);

export class FakeGitHub {
  constructor(store) {
    this.store = store;
    this.calls = [];
  }

  /** Returns [status, body]. */
  handle(method, path, query, body, headers) {
    // GitHub reads an encoded slash in a branch or file name as a slash; Octokit sends it that way.
    path = path.replace(/%2F/gi, '/');
    this.calls.push(`${method} ${path}`);
    const token = (headers.authorization ?? '').replace(/^(token|bearer)\s+/i, '');
    const login = ACCOUNTS[token];
    if (!login) return [401, { message: 'Bad credentials' }];
    try {
      for (const [verb, pattern, action] of this.#routes()) {
        const match = verb === method && pattern.exec(path);
        if (match) return action({ login, query, body: body ?? {}, args: match.slice(1).map(decodeURIComponent) });
      }
      return [404, { message: 'Not Found' }];
    } catch (error) {
      if (!error.status) throw error;
      return [error.status, { message: error.message }];
    }
  }

  #repo(name) {
    return this.store.get(name) ?? fail(404, 'Not Found');
  }

  #describe(repo) {
    const [owner, name] = repo.name.split('/');
    return {
      id: 1, name, full_name: repo.name, private: repo.private, description: repo.description, default_branch: 'main',
      owner: { login: owner, type: 'User' }, html_url: `https://github.com/${repo.name}`,
      clone_url: `https://github.com/${repo.name}.git`, permissions: { admin: true, push: true, pull: true },
    };
  }

  #routes() {
    const R = '/repos/([^/]+/[^/]+)';
    return [
      ['GET', /^\/user$/, ({ login }) => [200, { login, name: 'Parity Owner', type: 'User', public_repos: 3, avatar_url: 'https://example.test/avatar.png', html_url: `https://github.com/${login}` }]],
      ['POST', /^\/user\/repos$/, ({ login, body }) => this.#createRepo(login, body)],
      ['POST', /^\/orgs\/([^/]+)\/repos$/, ({ args, body }) => (args[0] === 'missing-org' ? [404, { message: 'Not Found' }] : this.#createRepo(args[0], body))],
      ['GET', new RegExp(`^${R}$`), ({ args }) => [200, this.#describe(this.#repo(args[0]))]],
      ['GET', new RegExp(`^${R}/commits$`), ({ args, query }) => this.#commits(this.#repo(args[0]), query)],
      ['GET', new RegExp(`^${R}/commits/([^/]+)$`), ({ args }) => [200, this.#commit(this.#repo(args[0]), args[1])]],
      ['GET', new RegExp(`^${R}/commits/([^/]+)/check-runs$`), ({ args }) => this.#checkRuns(...args)],
      ['GET', new RegExp(`^${R}/contents/(.+)$`), ({ args, query }) => this.#contents(args, query)],
      ['GET', new RegExp(`^${R}/git/refs?/heads/(.+)$`), ({ args }) => [200, this.#ref(this.#repo(args[0]), args[1])]],
      ['POST', new RegExp(`^${R}/git/refs$`), ({ args, body }) => this.#createRef(this.#repo(args[0]), body)],
      ['PATCH', new RegExp(`^${R}/git/refs/heads/(.+)$`), ({ args, body }) => this.#moveRef(this.#repo(args[0]), args[1], body)],
      ['GET', new RegExp(`^${R}/git/commits/([^/]+)$`), ({ args }) => [200, this.#gitCommit(this.#repo(args[0]), args[1])]],
      ['POST', new RegExp(`^${R}/git/commits$`), ({ args, body }) => this.#createCommit(this.#repo(args[0]), body)],
      ['GET', new RegExp(`^${R}/git/trees/([^/]+)$`), ({ args }) => this.#tree(this.#repo(args[0]), args[1])],
      ['POST', new RegExp(`^${R}/git/trees$`), ({ args, body }) => this.#createTree(this.#repo(args[0]), body)],
      ['GET', new RegExp(`^${R}/git/blobs/([^/]+)$`), ({ args }) => this.#blob(this.#repo(args[0]), args[1])],
      ['POST', new RegExp(`^${R}/git/blobs$`), ({ args, body }) => this.#createBlob(this.#repo(args[0]), body)],
      ['GET', new RegExp(`^${R}/pulls$`), ({ args, query }) => this.#listPulls(args[0], query)],
      ['POST', new RegExp(`^${R}/pulls$`), ({ args, body }) => this.#createPull(this.#repo(args[0]), body)],
      ['GET', new RegExp(`^${R}/pulls/(\\d+)$`), ({ args }) => [200, this.#showPull(this.#repo(args[0]), this.#pull(...args))]],
      ['PUT', new RegExp(`^${R}/pulls/(\\d+)/merge$`), ({ args, body }) => this.#merge(this.#repo(args[0]), this.#pull(...args), body)],
      ['GET', new RegExp(`^${R}/issues/(\\d+)/comments$`), ({ args }) => [200, this.#pull(...args).comments.map((body, i) => ({ id: i + 1, body }))]],
      ['POST', new RegExp(`^${R}/issues/(\\d+)/comments$`), ({ args, body }) => { this.#pull(...args).comments.push(body.body); return [201, { id: 1, body: body.body }]; }],
      ['GET', new RegExp(`^${R}/actions/runs$`), ({ args, query }) => this.#runs(this.#repo(args[0]), query)],
      ['GET', new RegExp(`^${R}/actions/runs/(\\d+)$`), ({ args }) => [200, this.#runById(...args)]],
      ['GET', new RegExp(`^${R}/actions/runs/(\\d+)/jobs$`), ({ args }) => this.#jobs(...args)],
      ['GET', new RegExp(`^${R}/actions/jobs/(\\d+)/logs$`), ({ args }) => [200, this.#log(...args)]],
    ];
  }

  #createRepo(owner, body) {
    const name = `${owner}/${body.name}`;
    if (this.store.has(name)) return [422, { message: 'Repository creation failed.', errors: [{ message: 'name already exists on this account' }] }];
    return [201, this.#describe(this.store.create(name, { empty: !body.auto_init, description: body.description ?? '', isPrivate: Boolean(body.private) }))];
  }

  #sha(repo, ref) {
    return this.store.resolve(repo, ref) ?? fail(422, `No commit found for SHA: ${ref}`);
  }

  #commit(repo, ref) {
    const sha = this.#sha(repo, ref);
    return { sha, commit: this.#gitCommit(repo, sha) };
  }

  #commits(repo, query) {
    const sha = this.#sha(repo, query.get('sha') ?? 'main');
    const list = this.store.git(repo.dir, ['rev-list', '--topo-order', `--max-count=${Number(query.get('per_page') ?? 30)}`, sha]).split('\n');
    return [200, list.map((one) => { const commit = this.#gitCommit(repo, one); return { sha: one, commit, parents: commit.parents }; })];
  }

  #gitCommit(repo, ref) {
    const sha = this.#sha(repo, ref);
    const [tree, parents, name, email, message] = this.store.about(repo, sha, ['show', '-s', '--format=%T%x00%P%x00%an%x00%ae%x00%B', sha]).split('\0');
    return { sha, tree: { sha: tree }, message: message.trimEnd(), author: { name, email }, parents: parents.split(' ').filter(Boolean).map((parent) => ({ sha: parent })) };
  }

  #contents([name, path], query) {
    const repo = this.#repo(name);
    const content = this.store.file(repo, this.#sha(repo, query.get('ref') ?? 'main'), path);
    if (content === null) fail(404, 'Not Found');
    return [200, { type: 'file', path, encoding: 'base64', content: Buffer.from(content).toString('base64') }];
  }

  #ref(repo, branch) {
    const sha = this.store.resolve(repo, `refs/heads/${branch}`) ?? fail(404, 'Not Found');
    return { ref: `refs/heads/${branch}`, object: { type: 'commit', sha } };
  }

  #createRef(repo, { ref, sha }) {
    if (this.store.resolve(repo, ref)) fail(422, 'Reference already exists');
    this.store.git(repo.dir, ['update-ref', ref, this.#sha(repo, sha)]);
    return [201, { ref, object: { type: 'commit', sha } }];
  }

  #moveRef(repo, branch, { sha, force = false }) {
    const old = this.#ref(repo, branch).object.sha;
    if (!force && !this.store.isAncestor(repo, old, this.#sha(repo, sha))) fail(422, 'Update is not a fast forward');
    this.store.git(repo.dir, ['update-ref', `refs/heads/${branch}`, sha]);
    return [200, this.#ref(repo, branch)];
  }

  #createCommit(repo, { message, tree, parents = [], author }) {
    return [201, this.#gitCommit(repo, this.store.writeCommit(repo, { message, tree, parents, author }))];
  }

  #tree(repo, sha) {
    const tree = this.store.tree(repo, sha) ?? fail(404, 'Not Found');
    return [200, { sha, tree, truncated: false }];
  }

  #createTree(repo, { base_tree: base, tree }) {
    const sha = this.store.writeTree(repo, base ?? null, tree);
    return [201, { sha, tree: this.store.tree(repo, sha), truncated: false }];
  }

  #blob(repo, sha) {
    const content = this.store.about(repo, sha, ['cat-file', 'blob', sha], { allowFailure: true, exact: true }) ?? fail(404, 'Not Found');
    return [200, { sha, encoding: 'base64', content: Buffer.from(content).toString('base64') }];
  }

  #createBlob(repo, { content, encoding = 'utf-8' }) {
    return [201, { sha: this.store.writeBlob(repo, encoding === 'base64' ? Buffer.from(content, 'base64') : content) }];
  }

  #pull(name, number) {
    return this.#repo(name).pulls.find((pull) => pull.number === Number(number)) ?? fail(404, 'Not Found');
  }

  #showPull(repo, pull) {
    const head = pull.merged ? pull.headSha : (this.store.resolve(repo, `refs/heads/${pull.head}`) ?? '');
    return {
      number: pull.number, title: pull.title, body: pull.body, state: pull.state, merged: pull.merged, mergeable: true,
      html_url: `https://github.com/${repo.name}/pull/${pull.number}`,
      head: { ref: pull.head, sha: head, repo: { full_name: repo.name } }, base: { ref: pull.base },
      merge_commit_sha: pull.mergeSha ?? null,
    };
  }

  #listPulls(name, query) {
    const repo = this.#repo(name);
    const head = query.get('head')?.split(':').pop();
    const state = query.get('state') ?? 'open';
    return [200, repo.pulls.filter((p) => (state === 'all' || p.state === state) && (!head || p.head === head)).map((p) => this.#showPull(repo, p))];
  }

  #createPull(repo, { title, body = '', head, base }) {
    if (!this.store.resolve(repo, `refs/heads/${head}`)) fail(422, 'Validation Failed');
    if (repo.pulls.some((p) => p.head === head && p.state === 'open')) fail(422, `A pull request already exists for ${head}.`);
    const pull = { number: repo.pulls.length + 1, title, body, head, base, state: 'open', merged: false, comments: [] };
    repo.pulls.push(pull);
    return [201, this.#showPull(repo, pull)];
  }

  #merge(repo, pull, { sha, merge_method: method = 'merge' }) {
    const head = this.store.resolve(repo, `refs/heads/${pull.head}`);
    if (pull.state !== 'open') fail(405, 'Pull Request is not mergeable');
    if (sha && sha !== head) fail(409, 'Head branch was modified. Review and try the merge again.');
    const base = this.store.resolve(repo, `refs/heads/${pull.base}`);
    const tree = this.store.git(repo.dir, ['merge-tree', '--write-tree', base, head], { allowFailure: true })?.split('\n')[0] ?? fail(405, 'Merge conflict');
    const parents = method === 'merge' ? [base, head] : [base];
    const message = `Merge pull request #${pull.number} from ${pull.head}`;
    const merged = this.store.writeCommit(repo, { message, tree, parents });
    this.store.git(repo.dir, ['update-ref', `refs/heads/${pull.base}`, merged]);
    Object.assign(pull, { state: 'closed', merged: true, mergeSha: merged, headSha: head });
    return [200, { sha: merged, merged: true, message: 'Pull Request successfully merged' }];
  }

  /** The verification run of a commit: decided by its files, so it needs no memory. */
  #run(repo, sha) {
    const files = this.store.tree(repo, sha);
    if (!files?.some(({ path }) => path === WORKFLOW)) return null;
    const contains = (word) => this.store.git(repo.dir, ['grep', '-q', '-F', word, sha, '--'], { allowFailure: true }) !== null;
    if (contains('PARITY_NO_RUN')) return null;
    return {
      id: runId(sha), head_sha: sha, path: WORKFLOW, event: 'push', status: 'completed',
      conclusion: contains('PARITY_FAIL_BUILD') || this.#unclosed(repo, files, sha) ? 'failure' : 'success', html_url: `https://github.com/${repo.name}/actions/runs/1`,
    };
  }

  /** The first Python file that would not compile, as far as counting brackets can tell. */
  #unclosed(repo, files, sha) {
    const count = (text, bracket) => text.split(bracket).length;
    return files.map(({ path }) => path).filter((path) => path.endsWith('.py')).find((path) => {
      const text = this.store.file(repo, sha, path) ?? '';
      return count(text, '(') !== count(text, ')');
    });
  }

  #log(name, id) {
    const repo = this.#repo(name);
    const sha = this.#runById(name, id).head_sha;
    const file = this.#unclosed(repo, this.store.tree(repo, sha), sha);
    return file
      ? `Run python -m compileall -q .\n*** Error compiling './${file}'...\nSyntaxError: '(' was never closed\n`
      : 'Run python -m pytest -q\nFAILED tests/test_parity.py::test_total - assert 3 == 4\n1 failed in 0.05s\n';
  }

  #runs(repo, query) {
    const run = this.#run(repo, this.#sha(repo, query.get('head_sha')));
    return [200, { total_count: run ? 1 : 0, workflow_runs: run ? [run] : [] }];
  }

  #runById(name, id) {
    const repo = this.#repo(name);
    const sha = this.store.git(repo.dir, ['rev-list', '--all']).split('\n').find((commit) => runId(commit) === Number(id));
    return (sha && this.#run(repo, sha)) || fail(404, 'Not Found');
  }

  #jobs(name, id) {
    const { conclusion } = this.#runById(name, id);
    const step = (stepName, result) => ({ name: stepName, status: 'completed', conclusion: result, started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:05Z' });
    return [200, { total_count: 1, jobs: [{ id: Number(id), name: 'verify', status: 'completed', conclusion, steps: [step('Checkout', 'success'), step('Build and test', conclusion)] }] }];
  }

  #checkRuns(name, ref) {
    const repo = this.#repo(name);
    const run = this.#run(repo, this.#sha(repo, ref));
    const checks = run ? [{ name: 'verify', status: run.status, conclusion: run.conclusion }] : [];
    return [200, { total_count: checks.length, check_runs: checks }];
  }
}
