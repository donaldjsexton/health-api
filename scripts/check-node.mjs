const major = Number(process.versions.node.split(".")[0] ?? "0");

// Next.js 14 supports Node.js 18.17+ and 20/22 LTS. Node 23+ frequently breaks dev bundling.
if (!(major === 18 || major === 20 || major === 22)) {
  console.error(
    [
      `Unsupported Node.js version: v${process.versions.node}`,
      "This project targets Node.js 18/20/22 (LTS).",
      "Fix: switch Node versions (e.g. `nvm install 22 && nvm use 22`) and re-run `npm run dev`."
    ].join("\n")
  );
  process.exit(1);
}

