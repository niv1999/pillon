export function onRequest({ env, request }) {
    return env.PILLON_API.fetch(request);
}
