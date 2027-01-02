import type { ProjectFile } from '../engine/code/read-answer.js';

const DESCRIPTION = 'Autonomous software project created and managed by TeamFlow AI Specialists.';

const readme = (name: string, description: string) => `# ${name}

${description || DESCRIPTION}

## Project Overview
This codebase is autonomously generated, tested, and maintained by TeamFlow Virtual Tech Specialists.

### TeamFlow Agent Stack
- **Tech Lead**: Architecture & review
- **DevOps Engineer**: CI/CD automation & release pipelines
- **Senior Backend**: Django / FastAPI / microservices
- **Senior Frontend**: Next.js 16 App Router & modern reactive UI
- **QA Engineer**: Automated test suites

### CI/CD Pipeline
Automated verification pipelines are configured in \`.github/workflows/teamflow-verify.yml\`, which installs dependencies with lifecycle scripts disabled, then builds and tests each Node and Python project.
`;

const GITIGNORE = `# Dependencies
node_modules/
.pnp
.pnp.js

# Environment variables
.env
.env.local
.env.development.local
.env.test.local
.env.production.local

# Python
__pycache__/
*.py[cod]
*$py.class
.venv/
venv/
env/

# Build artifacts
build/
dist/
out/
.next/

# Logs & runtime
*.log
npm-debug.log*
.DS_Store
Thumbs.db
`;

/** The first files of a generated project. Its test workflow is added by the commit itself. */
export const scaffold = (project: { name: string; description: string }): ProjectFile[] => [
  { path: 'README.md', content: readme(project.name, project.description) },
  { path: '.gitignore', content: GITIGNORE },
];
