// The fake GitHub's storage: real bare Git repositories in a temporary folder.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// Fixed, so the same work gives the same commit id on every run.
export const FIXED_DATE = '2026-01-01T00:00:00Z';

export class GitStore {
  constructor() {
    this.root = mkdtempSync(join(tmpdir(), 'teamflow-fake-github-'));
    this.repos = new Map();
  }

  close() {
    rmSync(this.root, { recursive: true, force: true, maxRetries: 5 });
  }

  has(name) {
    return this.repos.has(name.toLowerCase());
  }

  /** Without files it gets the README that GitHub writes itself. */
  create(name, { empty = false, description = '', files = { 'README.md': `# ${name.split('/')[1]}\n${description}\n` }, isPrivate = false } = {}) {
    const dir = join(this.root, `${name}.git`);
    mkdirSync(dir, { recursive: true });
    this.git(dir, ['init', '--bare', '-q', '-b', 'main', '.']);
    this.git(dir, ['config', 'http.receivepack', 'true']);
    const repo = { name, dir, description, private: isPrivate, pulls: [], refUpdates: [], known: new Map() };
    this.repos.set(name.toLowerCase(), repo);
    if (!empty) {
      const tree = this.writeTree(repo, null, Object.entries(files).map(([path, content]) => ({ path, content })));
      this.git(dir, ['update-ref', 'refs/heads/main', this.writeCommit(repo, { message: 'Initial commit', tree, parents: [] })]);
    }
    return repo;
  }

  get(name) {
    return this.repos.get(name.toLowerCase());
  }

  /** Runs git and returns its output, without the last line end unless `exact`; null when `allowFailure` and it failed. */
  git(dir, args, { input, env = {}, allowFailure = false, exact = false } = {}) {
    const result = spawnSync('git', args, {
      cwd: dir, input, encoding: 'utf8', maxBuffer: 1 << 26,
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', ...env },
    });
    if (result.status === 0) return exact ? result.stdout : result.stdout.replace(/\n$/, '');
    if (allowFailure) return null;
    throw new Error(`git ${args[0]}: ${result.stderr}`);
  }

  /** What git says about one object, by its id. That never changes, so git is asked once; a process is slow on Windows. */
  about(repo, id, args, options) {
    if (!/^[0-9a-f]{40}$/.test(id)) return this.git(repo.dir, args, options);
    const key = args.join(' ');
    const answer = repo.known.get(key) ?? this.git(repo.dir, args, options);
    if (answer !== null) repo.known.set(key, answer);
    return answer;
  }

  resolve(repo, ref) {
    const file = join(repo.dir, ref);
    if (ref.startsWith('refs/heads/') && existsSync(file)) return readFileSync(file, 'utf8').trim();
    return this.about(repo, ref, ['rev-parse', '--verify', '-q', `${ref}^{commit}`], { allowFailure: true });
  }

  file(repo, ref, path) {
    return this.git(repo.dir, ['show', `${ref}:${path}`], { allowFailure: true });
  }

  tree(repo, ref) {
    const lines = this.about(repo, ref, ['ls-tree', '-r', '-z', ref], { allowFailure: true });
    if (lines === null) return null;
    return lines.split('\0').filter(Boolean).map((line) => {
      const [, mode, type, sha, path] = /^(\d+) (\w+) (\w+)\t(.*)$/s.exec(line);
      return { path, mode, type, sha };
    });
  }

  /** Written here, not by git: a process for each file makes a large commit take minutes. */
  writeBlob(repo, content) {
    const bytes = Buffer.from(content);
    const object = Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes]);
    const sha = createHash('sha1').update(object).digest('hex');
    const folder = join(repo.dir, 'objects', sha.slice(0, 2));
    const file = join(folder, sha.slice(2));
    mkdirSync(folder, { recursive: true });
    if (!existsSync(file)) writeFileSync(file, deflateSync(object));
    return sha;
  }

  /** Entries as in GitHub's "create a tree": content or sha; sha null deletes the file. */
  writeTree(repo, base, entries) {
    const env = { GIT_INDEX_FILE: join(repo.dir, 'fake-index') };
    this.git(repo.dir, ['read-tree', base ?? '--empty'], { env });
    const input = entries.map(({ path, content, sha, mode = '100644' }) =>
      sha === null ? `0 ${'0'.repeat(40)}\t${path}\0` : `${mode} ${sha ?? this.writeBlob(repo, content)}\t${path}\0`).join('');
    this.git(repo.dir, ['update-index', '-z', '--index-info'], { env, input });
    return this.git(repo.dir, ['write-tree'], { env });
  }

  writeCommit(repo, { message, tree, parents, author }) {
    const { name = 'parity-owner', email = 'parity-owner@example.test' } = author ?? {};
    const env = {
      GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: FIXED_DATE,
      GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: FIXED_DATE,
    };
    return this.git(repo.dir, ['commit-tree', tree, ...parents.flatMap((sha) => ['-p', sha])], { input: message, env });
  }

  isAncestor(repo, older, newer) {
    return this.git(repo.dir, ['merge-base', '--is-ancestor', older, newer], { allowFailure: true }) !== null;
  }

  /** What a run left behind: branches, their own commits and files, pull requests and comments. */
  snapshot(name) {
    const repo = this.get(name);
    if (!repo) return null;
    const branches = (this.git(repo.dir, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']) || '').split('\n').filter(Boolean);
    const log = (ref) => this.git(repo.dir, ['log', '--topo-order', '--format=%an <%ae>%x09%s', ref]).split('\n');
    return {
      branches: Object.fromEntries(branches.map((branch) => [branch, {
        commits: log(branch),
        files: Object.fromEntries(this.tree(repo, branch).map(({ path }) => [path, this.file(repo, branch, path)])),
      }])),
      pulls: repo.pulls.map(({ number, title, body, head, base, state, merged, comments }) => ({
        number, title, body, head, base, state, merged,
        // The new version ends each one with a mark that GitHub does not show, so that it never writes one twice.
        comments: comments.map((comment) => comment.replace(/\n\n<!-- teamflow-step: \S+ -->$/, '')),
      })),
    };
  }

  /** Commit ids of one repository, or of all, in the order they were made, so texts can say "<commit 1>" instead. */
  commits(name) {
    return (name ? [this.get(name)] : [...this.repos.values()]).filter(Boolean).flatMap((repo) =>
      (this.git(repo.dir, ['rev-list', '--all', '--reverse', '--topo-order'], { allowFailure: true }) || '').split('\n').filter(Boolean));
  }

  /** Git's own HTTP protocol, for clients that clone and push. */
  serve(request, response, url) {
    const cgi = spawn('git', ['http-backend'], {
      env: {
        ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_PROJECT_ROOT: this.root, GIT_HTTP_EXPORT_ALL: '1', REMOTE_USER: 'parity',
        PATH_INFO: url.pathname, QUERY_STRING: url.search.slice(1), REQUEST_METHOD: request.method,
        CONTENT_TYPE: request.headers['content-type'] ?? '', CONTENT_LENGTH: request.headers['content-length'] ?? '',
        HTTP_CONTENT_ENCODING: request.headers['content-encoding'] ?? '', GIT_PROTOCOL: request.headers['git-protocol'] ?? '',
      },
    });
    request.pipe(cgi.stdin).on('error', () => {});
    let head = Buffer.alloc(0);
    let sent = false;
    cgi.stdout.on('data', (chunk) => {
      if (sent) { response.write(chunk); return; }
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf('\r\n\r\n');
      if (end < 0) return;
      const headers = Object.fromEntries(head.subarray(0, end).toString().split('\r\n').map((line) => line.split(/:\s*/, 2)));
      response.writeHead(Number.parseInt(headers.Status ?? '200', 10), headers);
      response.write(head.subarray(end + 4));
      sent = true;
    });
    cgi.on('close', () => { if (!sent) response.writeHead(500); response.end(); });
  }

  exists(pathname) {
    return existsSync(join(this.root, pathname.split('.git/')[0].slice(1) + '.git'));
  }
}
