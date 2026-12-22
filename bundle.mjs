import { readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
const html = read("dist/index.html");
const js = read("dist" + html.match(/src="([^"]+\.js)"/)[1]);
const css = read("dist" + html.match(/href="([^"]+\.css)"/)[1]);
const licenses = [
  "@fontsource-variable/inter",
  "@fontsource-variable/fraunces",
  "@fontsource/ibm-plex-mono",
  "lucide",
  "@eslint-community/regexpp",
]
  .map((name) => read("node_modules/" + name + "/LICENSE"))
  .join("\n");
const out = html
  .replace(/<script type="module"[^>]*><\/script>/, "")
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
  .replace(
    "<head>",
    `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
  )
  .replace(
    "</body>",
    () =>
      `<!--${licenses.replaceAll("--", "- -")}--><script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script></body>`,
  );
writeFileSync("dist/index.html", out);
writeFileSync("regex-theatre.html", out);
writeFileSync("index.html", out);
