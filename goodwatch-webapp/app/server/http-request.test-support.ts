import assert from "node:assert/strict"
import { once } from "node:events"
import type { Server } from "node:http"
import { Duplex } from "node:stream"

export async function requestJsonInMemory(
	server: Server,
	target: string,
	headerLines: readonly string[],
): Promise<unknown> {
	const chunks: Buffer[] = []
	const socket = new Duplex({
		read() {},
		write(chunk, _encoding, callback) {
			chunks.push(Buffer.from(chunk))
			callback()
		},
	})
	const finished = once(socket, "finish")
	// Feed wire headers through Node's HTTP parser so casing, duplicates and request diagnostics stay real.
	server.emit("connection", socket)
	socket.push(
		Buffer.from(
			[
				`GET ${target} HTTP/1.1`,
				"Host: goodwatch.test",
				"Connection: close",
				...headerLines,
				"",
				"",
			].join("\r\n"),
		),
	)
	await finished
	const response = Buffer.concat(chunks).toString()
	assert.match(response, /^HTTP\/1\.1 200 OK\r\n/)
	return JSON.parse(response.slice(response.indexOf("\r\n\r\n") + 4))
}
