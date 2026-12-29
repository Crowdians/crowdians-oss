import { PassThrough } from "node:stream";

export function terminal(...answers) {
  const input = new PassThrough();
  const output = new PassThrough();
  input.isTTY = output.isTTY = true;
  let text = "";
  output.on("data", data => {
    text += data;
    if (!input.setRawMode && /(:|\]) $/.test(data.toString())) {
      const answer = answers.shift();
      setImmediate(() => answer === undefined ? input.end() : input.write(answer + "\n"));
    }
  });
  return { input, output, text: () => text };
}
