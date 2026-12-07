# Intelligence Layer

A free-first quality-engineering companion for AI-assisted project work.

The project has two delivery modes:

- **ChatGPT Free Mode:** a Project instruction pack and reference playbook that work within a regular ChatGPT Project. This is the practical path for personal Free accounts.
- **Remote MCP Mode:** a stateless MCP server for MCP-compatible clients, deployable on Cloudflare Workers' free tier. Direct custom-MCP installation in ChatGPT itself requires an eligible workspace plan, so it is not a prerequisite for using Free Mode.

It improves process quality through explicit requirements, traceable plans, risk review, test evidence, and a delivery gate. It does not modify a model's weights or guarantee that a host model will invoke tools.

## Repository status

The initial implementation is being established on a feature branch. See [docs/SESSION_CHECKPOINT.md](docs/SESSION_CHECKPOINT.md) for verified status and next steps.

## Free-first principles

- No paid model API calls in the MVP.
- No paid hosting dependency.
- Keep secrets out of Git.
- Use GitHub Actions for CI.
- Use ChatGPT Projects (available on Free) for persistent instructions and reference files.
- Keep the MCP server independently useful for compatible clients.

## Quick links

- [Free Mode setup](docs/FREE_MODE_SETUP.md)
- [Project instructions](chatgpt-project/PROJECT_INSTRUCTIONS.md)
- [Operating playbook](chatgpt-project/INTELLIGENCE_LAYER_PLAYBOOK.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Product brief](docs/PRODUCT_BRIEF.md)
- [Engineering rules](AGENTS.md)

## License

No license has been selected. All rights reserved by default; do not redistribute until the repository owner adds a license.
