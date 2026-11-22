import { err, ok } from '@averoverse/game-core';
import { notBound, type PlatformResult, upstreamError } from './result';

/**
 * Workers AI.
 *
 * The model runs inside Cloudflare's GPU pool through the `AI` binding; calls
 * are recorded by AI Gateway when `gateway` is set, which is what gives cost
 * attribution and caching without a second network hop to another vendor.
 *
 * Typed as a narrow structural call rather than importing generated model
 * interfaces: the model catalogue changes monthly, and a scaffold must not stop
 * compiling because a model id was retired. The id lives in one constant.
 */
export const DEFAULT_TEXT_MODEL = '@cf/meta/llama-3.1-8b-instruct' as const;

export interface AiTextInput {
  prompt: string;
  system?: string;
  gateway?: string;
}

type AiRunner = (model: string, inputs: Record<string, unknown>) => Promise<unknown>;

export function isAiBound(env: Env): boolean {
  return Boolean(env.AI);
}

export async function runText(
  env: Env,
  input: AiTextInput,
): Promise<PlatformResult<{ text: string; model: string }>> {
  if (!env.AI) return err(notBound('AI'));

  try {
    const run = env.AI.run.bind(env.AI) as unknown as AiRunner;
    const response = await run(DEFAULT_TEXT_MODEL, {
      prompt: input.prompt,
      ...(input.system ? { system: input.system } : {}),
      ...(input.gateway ? { gateway: input.gateway } : {}),
    });

    const text =
      typeof response === 'object' && response !== null && 'response' in response
        ? String((response as { response?: unknown }).response ?? '')
        : '';

    return ok({ text, model: DEFAULT_TEXT_MODEL });
  } catch (cause) {
    return err(upstreamError(cause instanceof Error ? cause.message : 'AI inference failed'));
  }
}
