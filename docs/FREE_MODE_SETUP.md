# Using Intelligence Layer with ChatGPT Free on Android

## Recommended integration

Use a ChatGPT Project named **Intelligence Layer**. Projects keep their own chats, instructions, and reference files together and are available in ChatGPT Free and the Android app.

This is the supported no-cost workflow for a personal Free account. It installs the project's operating instructions and playbook as persistent context; it does **not** install or execute the remote MCP tools inside ChatGPT.

## Create the Project on Android

1. Open ChatGPT and open **Explore → Projects**. In the Android Apps layout, open **More → Projects**. The exact entry point can vary with the app layout.
2. Tap the **+** button and create a project named **Intelligence Layer**.
3. Open the new project. Tap the **•••** menu, then **Project settings**.
4. In **Instructions**, paste the complete contents of [PROJECT_INSTRUCTIONS.md](../chatgpt-project/PROJECT_INSTRUCTIONS.md).
5. Open the project's sources/files area and upload [INTELLIGENCE_LAYER_PLAYBOOK.md](../chatgpt-project/INTELLIGENCE_LAYER_PLAYBOOK.md) as a project file.
6. Start development conversations inside this Project.

Free supports up to five files per Project. This setup needs only one uploaded file; the instruction pack goes into the Project Instructions field.

## First message inside the Project

Start a new chat inside the Intelligence Layer Project and send:

> Apply the Intelligence Layer workflow. First inspect the repository and relevant files. Formalize my requirements, constraints, assumptions, non-goals, and acceptance criteria. Map every implementation step to requirement IDs. Make the smallest safe change on a feature branch, run the available tests, inspect the final diff, and report evidence and remaining risks. Never claim that a tool was called, a test passed, or a deployment happened unless you have direct evidence.

For future substantial tasks, you can simply say: **Apply the Intelligence Layer workflow.**

## What this mode can and cannot do

- Project instructions and the playbook give ChatGPT persistent workflow guidance and project context.
- They do not add new executable tools, force a tool call, or change the underlying model.
- Use the GitHub app/connection when available in the current ChatGPT account. Otherwise, provide the repository URL or upload the relevant files and ask the assistant to state exactly what it inspected.
- The Project does not automatically invoke this repository's remote MCP server.

## Remote MCP availability

The remote MCP server remains available to other compatible MCP clients at:

- MCP endpoint: `https://intelligence-layer-mcp.miojoplays.workers.dev/mcp`
- Health check: `https://intelligence-layer-mcp.miojoplays.workers.dev/health`

The endpoint uses a private single-owner bearer token. It does not implement OAuth 2.1, per-user identities, or multi-user authorization. Do not paste `MCP_ACCESS_TOKEN` into Project instructions, chats, repository files, screenshots, or third-party web inspectors.

Current OpenAI availability notes (checked 2026-12-07):

- Custom MCP connections in ChatGPT are available to Business and Enterprise/Edu workspaces on ChatGPT web.
- ChatGPT's Help Center says custom MCP connections are not available in the mobile app.
- Pro has limited read/fetch-only custom MCP support; this does not apply to a personal Free account.
- Therefore, do not promise direct MCP integration with a personal ChatGPT Free account or through the Android app.

When a suitable trusted MCP client becomes available, configure the endpoint and bearer token only in that client's secure connection settings. Prefer OAuth before any multi-user distribution; the current server is single-owner.

## Safety and limits

- Never paste secrets, API keys, access tokens, passwords, or `.env` files into ChatGPT.
- Do not store secrets or sensitive personal/customer data in technical lessons.
- The workflow pack reduces omissions but cannot guarantee correctness.
- Free plan project-file and model/tool usage limits still apply.
- No OpenAI API key, paid model API, or external model is required for Free Mode.

## Official references

- [Projects in ChatGPT](https://help.openai.com/en/articles/10169521-projects-in-chatgpt)
- [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
