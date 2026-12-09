// Reads a password from the terminal without showing it: nothing is
// echoed, so it isn't on the screen, in the scrollback or in a recording.
// What's typed is kept exactly, spaces at the ends too.

type Typing = { typed: string; done?: "entered" | "cancelled" };

// An arrow or function key arrives as an escape sequence (ESC [ D).
// biome-ignore lint/suspicious/noControlCharactersInRegex: ESC is what it matches
const ESCAPE_SEQUENCE = /\u001b(\[[0-9;]*[A-Za-z~]|O.)?/g;

// One chunk of keys from a raw terminal: Enter ends, Ctrl+C cancels,
// Backspace takes back a character, arrows and other control keys are
// ignored.

export function pressKeys(typed: string, chunk: string): Typing {
	let text = typed;
	for (const key of chunk.replace(ESCAPE_SEQUENCE, "")) {
		if (key === "\r" || key === "\n") return { typed: text, done: "entered" };
		if (key === "\u0003") return { typed: "", done: "cancelled" };
		if (key === "\u007f" || key === "\b")
			text = Array.from(text).slice(0, -1).join("");
		else if (key >= " ") text += key;
	}
	return { typed: text };
}

export function readSecret(question: string): Promise<string> {
	const { stdin, stdout } = process;
	if (!stdin.isTTY) {
		throw new Error("Run it in a terminal: the password is typed, never piped");
	}
	stdout.write(`${question} `);
	stdin.setRawMode(true);
	stdin.setEncoding("utf8");
	stdin.resume();
	return new Promise((resolve, reject) => {
		let typed = "";
		const onKeys = (chunk: string) => {
			const next = pressKeys(typed, chunk);
			typed = next.typed;
			if (!next.done) return;
			stdin.off("data", onKeys);
			stdin.setRawMode(false);
			stdin.pause();
			stdout.write("\n");
			if (next.done === "entered") resolve(typed);
			else reject(new Error("Cancelled"));
		};
		stdin.on("data", onKeys);
	});
}
