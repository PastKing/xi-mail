export const DEFAULT_AI_MODEL = '@cf/ibm-granite/granite-4.0-h-micro';

/**
 * 收信验证码提取用的文本模型。更新时同时核对 Wrangler 的模型列表、输入输出格式和停用公告。
 * https://developers.cloudflare.com/workers-ai/models/
 * https://developers.cloudflare.com/changelog/product/workers-ai/
 */
export const AI_CODE_MODELS = [
	// 按 1000 个输入、16 个输出 token 估算，单次低于 10 Neurons 的型号优先展示。
	// https://developers.cloudflare.com/workers-ai/platform/pricing/
	{ id: DEFAULT_AI_MODEL, name: 'Granite 4.0 H Micro', tag: 'lowCost' },
	{ id: '@cf/meta/llama-3.2-11b-vision-instruct', name: 'Llama 3.2 11B Vision', tag: 'lowCost' },
	{ id: '@cf/daily-co/phonellm-mini-alpha-2', name: 'PhoneLLM Mini Alpha 2', tag: 'lowCost' },
	{ id: '@cf/zai-org/glm-4.7-flash', name: 'GLM-4.7-Flash', mode: 'direct', tag: 'lowCost' },
	{ id: '@cf/google/gemma-4-26b-a4b-it', name: 'Gemma 4 26B A4B', mode: 'direct', tag: 'lowCost' },
	{ id: '@cf/aisingapore/gemma-sea-lion-v4-27b-it', name: 'Gemma SEA-LION V4 27B' },
	{ id: '@cf/qwen/qwen3.8-27b', name: 'Qwen3.8 27B', mode: 'direct' },
	{ id: '@cf/qwen/qwen2.5-coder-32b-instruct', name: 'Qwen2.5 Coder 32B' },
	{ id: '@cf/openai/gpt-oss-20b', name: 'GPT-OSS 20B', mode: 'reasoning' },
	{ id: '@cf/openai/gpt-oss-120b', name: 'GPT-OSS 120B', mode: 'reasoning' },
	{ id: '@cf/meta/llama-4-scout-17b-16e-instruct', name: 'Llama 4 Scout 17B' },
	{ id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Llama 3.3 70B FP8 Fast' },
	{ id: '@cf/mistralai/mistral-small-3.1-24b-instruct', name: 'Mistral Small 3.1 24B' }
];

const models = new Map(AI_CODE_MODELS.map(model => [model.id, model]));

export function resolveAiModel(id, envFallback) {
	if (models.has(id)) return id;
	if (models.has(envFallback)) return envFallback;
	return DEFAULT_AI_MODEL;
}

export function codeModelOptions(id) {
	switch (models.get(id)?.mode) {
		case 'direct':
			return { max_completion_tokens: 64, chat_template_kwargs: { enable_thinking: false } };
		case 'reasoning':
			return { max_tokens: 512 };
		default:
			return { max_tokens: 64 };
	}
}
