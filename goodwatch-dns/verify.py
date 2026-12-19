#!/usr/bin/env python3
"""Verify private answers, absence of public IPv6 fallback, and public forwarding.

Usage: python3 goodwatch-dns/verify.py [resolver-address] [port]
Requires dnspython. Does not change client DNS settings.
"""
import pathlib
import sys

import dns.resolver

resolver = dns.resolver.Resolver(configure=False)
resolver.nameservers = [sys.argv[1] if len(sys.argv) > 1 else "10.0.0.10"]
resolver.port = int(sys.argv[2]) if len(sys.argv) > 2 else 53
resolver.lifetime = 5
for line in pathlib.Path(__file__).with_name("private.hosts").read_text().splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    address, *names = line.split()
    for name in names:
        for tcp in [False, True]:
            answer = resolver.resolve(name, "A", tcp=tcp)
            assert [record.address for record in answer] == [address], (name, answer)
            try:
                resolver.resolve(name, "AAAA", tcp=tcp)
            except dns.resolver.NoAnswer:
                pass
            else:
                raise AssertionError(f"Unexpected IPv6 answer for private name {name}")
        print(f"PASS {name}: private A, empty AAAA, TCP and UDP")
assert resolver.resolve("goodwatch.app", "A")
print("PASS public DNS forwarding")
