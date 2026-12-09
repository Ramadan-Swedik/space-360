import { expect, test } from "bun:test";

// The JWT lab (Day 10's stretch): what a signed token is, by hand. The app
// itself doesn't use JWTs: its login is a Better Auth session (why:
// docs/design.md, "Sessions, not JWTs"). Never hand-roll this for real.

const encoder = new TextEncoder();
const base64url = (bytes: Uint8Array | string) =>
	Buffer.from(bytes).toString("base64url");
const key = await crypto.subtle.importKey(
	"raw",
	encoder.encode("the server's secret, at least 32 characters"),
	{ name: "HMAC", hash: "SHA-256" },
	false,
	["sign", "verify"],
);

async function sign(claims: Record<string, unknown>) {
	const head = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
	const body = base64url(JSON.stringify(claims));
	const signature = new Uint8Array(
		await crypto.subtle.sign("HMAC", key, encoder.encode(`${head}.${body}`)),
	);
	return `${head}.${body}.${base64url(signature)}`;
}

// What a server does with a token: the signature first, then the expiry.
async function verify(token: string) {
	const [head = "", body = "", signature = ""] = token.split(".");
	const valid = await crypto.subtle.verify(
		"HMAC",
		key,
		Buffer.from(signature, "base64url"),
		encoder.encode(`${head}.${body}`),
	);
	if (!valid) return { status: 401, reason: "signature" };
	const claims = JSON.parse(Buffer.from(body, "base64url").toString());
	if (claims.exp * 1000 < Date.now()) return { status: 401, reason: "expired" };
	return { status: 200, claims };
}

const inAnHour = () => Math.floor(Date.now() / 1000) + 60 * 60;

test("anyone can read a JWT: it's signed, not encrypted", async () => {
	const token = await sign({
		sub: "user-1",
		role: "subscriber",
		exp: inAnHour(),
	});
	const body = token.split(".")[1] ?? "";
	// No key needed to read it, so a phone number put in it isn't secret.
	expect(JSON.parse(Buffer.from(body, "base64url").toString())).toMatchObject({
		role: "subscriber",
	});
	expect(await verify(token)).toMatchObject({ status: 200 });
});

test("a token whose role was changed gets 401", async () => {
	const token = await sign({
		sub: "user-1",
		role: "subscriber",
		exp: inAnHour(),
	});
	const [head, , signature] = token.split(".");
	const promoted = base64url(
		JSON.stringify({ sub: "user-1", role: "admin", exp: inAnHour() }),
	);
	expect(await verify(`${head}.${promoted}.${signature}`)).toEqual({
		status: 401,
		reason: "signature",
	});
});

test("an expired token gets 401, and nothing ends one sooner", async () => {
	const lastHour = Math.floor(Date.now() / 1000) - 60;
	expect(
		await verify(await sign({ sub: "user-1", role: "admin", exp: lastHour })),
	).toEqual({ status: 401, reason: "expired" });
	// Unlike a session, the server keeps no list of tokens: a banned
	// person's token works until its exp. That's why the app uses sessions.
	const stillValid = await sign({
		sub: "banned-user",
		role: "admin",
		exp: inAnHour(),
	});
	expect(await verify(stillValid)).toMatchObject({ status: 200 });
});
