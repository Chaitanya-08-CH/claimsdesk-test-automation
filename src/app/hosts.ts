/** Stops the suite from ever writing to a site it wasn't meant for. */
export function checkHost(address: string, allowed = process.env.ALLOWED_HOSTS) {
  const hosts = (allowed ?? 'localhost,127.0.0.1').split(',').map((host) => host.trim());
  const { hostname } = new URL(address);
  if (!hosts.includes(hostname)) {
    throw new Error(
      `The tests change data, so they run only against ${hosts.join(', ')}. ` +
        `${hostname} is not on that list. Set ALLOWED_HOSTS if you own it.`,
    );
  }
}
