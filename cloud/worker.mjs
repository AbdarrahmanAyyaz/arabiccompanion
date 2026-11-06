import assets from "./assets.generated.mjs";
import { handleHostedRequest } from "./hosted-api.mjs";
export default {
  fetch(request, env) {
    return handleHostedRequest(request, env, { assets });
  },
};
