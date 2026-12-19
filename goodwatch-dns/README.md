# Private DNS

CoreDNS runs on HQ at `10.0.0.10:53` (TCP and UDP). Connect through WireGuard or
the private network to use it.

```sh
docker compose config --quiet
docker compose up -d
python3 verify.py
```

`verify.py` requires dnspython. It checks both DNS transports, private addresses,
empty IPv6 answers for private names, and public forwarding.

To add a private application:

1. Add its hostname to the first server block in `Corefile`.
2. Add its private proxy address and hostname to `private.hosts`.
3. Add its HTTPS route to `../goodwatch-proxy/private/Caddyfile`.
4. Deploy the files, verify resolution, and reload the private proxy after validation.

Exact private zones never forward unresolved record types to public DNS. All other
names continue through public DNS resolvers. Private hostnames do not require public
A/AAAA records. Certificates use DNS-01 separately through the private proxy.

Configure clients to use this resolver only after private HTTPS is ready. With
split DNS, route these exact private names to HQ. Otherwise, use HQ for all DNS
while the VPN is connected; it forwards public queries. A public fallback resolver
can bypass the private answers and should not be configured for these names.
