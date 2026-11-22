import { createApp } from './app';
import { Lobby } from './durable/lobby';
import { PlayerFarm } from './durable/player-farm';

/**
 * Worker entry point.
 *
 * The Durable Object classes must be exported from the same module that
 * `wrangler.jsonc` points at — that is how the runtime resolves the class names
 * declared under `durable_objects.bindings`.
 */
export { Lobby, PlayerFarm };

const app = createApp();

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
