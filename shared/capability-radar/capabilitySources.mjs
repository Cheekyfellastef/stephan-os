// Curated browse links, not a live feed or an installed-capability registry.
// A check date records a source-page check, not verification of its listings.
const DEFAULT_REUSE_STATUS = 'Check individual project licences';

export const CAPABILITY_RADAR_SOURCES = [
  {
    id: 'mcp-servers', name: 'modelcontextprotocol/servers', ecosystem: 'GitHub',
    url: 'https://github.com/modelcontextprotocol/servers', category: 'MCP & Plugins',
    description: 'MCP server implementations and links to the server ecosystem.', kind: 'repository',
  },
  {
    id: 'mcp-sdks', name: 'modelcontextprotocol SDK repositories', ecosystem: 'GitHub',
    url: 'https://github.com/modelcontextprotocol', category: 'MCP & Plugins',
    description: 'MCP project repositories, SDKs and protocol tooling.', kind: 'directory',
  },
  {
    id: 'mcpservers-org', name: 'mcpservers.org', ecosystem: 'Directory',
    url: 'https://mcpservers.org', category: 'MCP & Plugins',
    description: 'Community directory for discovering MCP servers.', kind: 'directory',
  },
  {
    id: 'ollama-core', name: 'ollama/ollama', ecosystem: 'GitHub',
    url: 'https://github.com/ollama/ollama', category: 'AI Models & Tools',
    description: 'Ollama runtime source for running language models locally.', kind: 'repository',
  },
  {
    id: 'ollama-js', name: 'ollama/ollama-js', ecosystem: 'GitHub',
    url: 'https://github.com/ollama/ollama-js', category: 'AI Models & Tools',
    description: 'JavaScript client source for connecting applications to Ollama.', kind: 'repository',
  },
  {
    id: 'ollama-python', name: 'ollama/ollama-python', ecosystem: 'GitHub',
    url: 'https://github.com/ollama/ollama-python', category: 'AI Models & Tools',
    description: 'Python client source for connecting applications to Ollama.', kind: 'repository',
  },
  {
    id: 'llama-index', name: 'run-llama/llama_index', ecosystem: 'GitHub',
    url: 'https://github.com/run-llama/llama_index', category: 'Agents & Automation',
    description: 'LlamaIndex source for retrieval and data-connected AI applications.', kind: 'repository',
  },
  {
    id: 'langgraph', name: 'langchain-ai/langgraph', ecosystem: 'GitHub',
    url: 'https://github.com/langchain-ai/langgraph', category: 'Agents & Automation',
    description: 'LangGraph source for agent workflows and orchestration.', kind: 'repository',
  },
  {
    id: 'langchain', name: 'langchain-ai/langchain', ecosystem: 'GitHub',
    url: 'https://github.com/langchain-ai/langchain', category: 'Agents & Automation',
    description: 'LangChain source and integrations for AI applications.', kind: 'repository',
  },
  {
    id: 'n8n', name: 'n8n-io/n8n', ecosystem: 'GitHub',
    url: 'https://github.com/n8n-io/n8n', category: 'Agents & Automation',
    description: 'Workflow automation source and integrations to evaluate for reuse.', kind: 'repository',
  },
  {
    id: 'awesome-ai-agents-2026', name: 'caramaschiHG/awesome-ai-agents-2026', ecosystem: 'GitHub',
    url: 'https://github.com/caramaschiHG/awesome-ai-agents-2026', category: 'Open Source',
    description: 'Community-maintained collection of AI agent projects.', kind: 'directory',
  },
  {
    id: 'awesome-opensource-ai', name: 'alvinreal/awesome-opensource-ai', ecosystem: 'GitHub',
    url: 'https://github.com/alvinreal/awesome-opensource-ai', category: 'Open Source',
    description: 'Community-maintained collection of open AI projects and tools.', kind: 'directory',
  },
  {
    id: 'hf-models', name: 'Hugging Face models', ecosystem: 'Hugging Face',
    url: 'https://huggingface.co/models', category: 'AI Models & Tools',
    description: 'Model repositories with model cards, files and project terms.', kind: 'directory',
    reuseStatus: 'Check code, model and data licences',
  },
  {
    id: 'hf-spaces', name: 'Hugging Face Spaces', ecosystem: 'Hugging Face',
    url: 'https://huggingface.co/spaces', category: 'AI Models & Tools',
    description: 'AI application demos covering image, speech, music, 3D and other tasks.', kind: 'gallery',
    reuseStatus: 'Check code, model and data licences', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'hf-papers', name: 'Hugging Face papers', ecosystem: 'Hugging Face',
    url: 'https://huggingface.co/papers', category: 'AI Models & Tools',
    description: 'AI research papers and community discussion for further investigation.', kind: 'directory',
  },
  {
    id: 'awesome-sites', name: 'Awesome Sites', ecosystem: 'ChatGPT Sites',
    url: 'https://awesomesites.ai/', category: 'Apps & Websites',
    description: 'Community gallery of creations made with ChatGPT Sites.', kind: 'gallery',
    reuseStatus: 'Check individual project permissions', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'openai-showcase', name: 'OpenAI Developer Showcase', ecosystem: 'OpenAI',
    url: 'https://developers.openai.com/showcase', category: 'Apps & Websites',
    description: 'Official gallery of games, apps, websites and API demos built with Codex and OpenAI tools.', kind: 'gallery',
    reuseStatus: 'Source and licence vary by project', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'chatgpt-website-showcase', name: 'ChatGPT Website Showcase', ecosystem: 'OpenAI',
    url: 'https://learn.chatgpt.com/showcase/websites', category: 'Apps & Websites',
    description: 'Website examples with technology filters including React, Three.js and JavaScript.', kind: 'gallery',
    reuseStatus: 'Gallery; reuse permission unverified', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'github-explore', name: 'GitHub Explore', ecosystem: 'GitHub',
    url: 'https://github.com/explore', category: 'Open Source',
    description: 'Discover software repositories, topics and community collections.', kind: 'directory',
    reuseStatus: 'Check repository licence', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'mcp-registry', name: 'Official MCP Registry', ecosystem: 'MCP',
    url: 'https://registry.modelcontextprotocol.io/', category: 'MCP & Plugins',
    description: 'Searchable registry of Model Context Protocol servers with API documentation.', kind: 'directory',
    reuseStatus: 'Check server licence and service terms', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'clawhub', name: 'ClawHub', ecosystem: 'OpenClaw',
    url: 'https://hub.openclaw.ai/', category: 'MCP & Plugins',
    description: 'OpenClaw skills and plugins with featured, trending and creator listings.', kind: 'directory',
    reuseStatus: 'Check package licence and requirements', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'threejs-examples', name: 'Three.js Examples', ecosystem: 'Three.js',
    url: 'https://threejs.org/examples/', category: 'VR & Spatial',
    description: 'Official interactive 3D graphics examples for exploring rendering techniques.', kind: 'gallery',
    reuseStatus: 'Check example source and asset licences', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'webxr-samples', name: 'WebXR Samples', ecosystem: 'WebXR',
    url: 'https://immersive-web.github.io/webxr-samples/', category: 'VR & Spatial',
    description: 'WebXR API demonstrations with sample source and model attribution links.', kind: 'gallery',
    reuseStatus: 'Check source licence and model attribution', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'aframe-examples', name: 'A-Frame Examples', ecosystem: 'A-Frame',
    url: 'https://aframe.io/examples/', category: 'VR & Spatial',
    description: 'Browser VR demonstrations including hand tracking, model viewing and interfaces.', kind: 'gallery',
    reuseStatus: 'Check each demo source and asset licences', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'poly-haven', name: 'Poly Haven', ecosystem: 'Poly Haven',
    url: 'https://polyhaven.com/', category: '3D Assets',
    description: 'Downloadable HDRIs, textures and 3D models for spatial environments.', kind: 'assets',
    reuseStatus: 'CC0 asset files; website content has separate terms', lastCheckedAt: '2026-12-14',
  },
  {
    id: 'ambientcg', name: 'ambientCG', ecosystem: 'ambientCG',
    url: 'https://ambientcg.com/', category: '3D Assets',
    description: 'PBR materials, HDRIs and 3D assets for environments and objects.', kind: 'assets',
    reuseStatus: 'CC0 asset files and material previews', lastCheckedAt: '2026-12-14',
  },
].map((source) => ({ reuseStatus: DEFAULT_REUSE_STATUS, lastCheckedAt: null, ...source }));

export const CAPABILITY_SOURCE_CATEGORIES = [...new Set(
  CAPABILITY_RADAR_SOURCES.map((source) => source.category),
)].sort();

export function filterCapabilitySources(sources, { query = '', category = 'all' } = {}) {
  const search = typeof query === 'string' ? query.trim().toLowerCase() : '';
  return (Array.isArray(sources) ? sources : []).filter((source) => {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return false;
    if (category !== 'all' && source.category !== category) return false;
    if (!search) return true;
    return [source.name, source.description, source.ecosystem, source.category]
      .filter((value) => typeof value === 'string')
      .join(' ')
      .toLowerCase()
      .includes(search);
  });
}
