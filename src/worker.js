import { WorkerEntrypoint } from "cloudflare:workers";
import worker from "./index.js";

export class InternalMcp extends WorkerEntrypoint {
  async fetch(request) {
    return worker.fetch(request, this.env, this.ctx);
  }
}

export default worker;
