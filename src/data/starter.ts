import type { WorkspaceNode } from "@/lib/types";

/** The starter project every new workspace begins with. */
export function starterNodes(): WorkspaceNode[] {
  return [
    { id: "f-index", path: "index.html", type: "file", content: INDEX_HTML },
    { id: "f-style", path: "style.css", type: "file", content: STYLE_CSS },
    { id: "f-script", path: "script.js", type: "file", content: SCRIPT_JS },
    { id: "d-src", path: "src", type: "folder" },
    { id: "f-main-py", path: "src/main.py", type: "file", content: MAIN_PY },
    { id: "f-main-cpp", path: "src/main.cpp", type: "file", content: MAIN_CPP },
    { id: "f-readme", path: "README.md", type: "file", content: README_MD },
    { id: "f-pkg", path: "package.json", type: "file", content: PACKAGE_JSON },
    { id: "f-test", path: "script.test.js", type: "file", content: SCRIPT_TEST },
    { id: "f-data-json", path: "data.json", type: "file", content: DATA_JSON },
    { id: "f-data-csv", path: "data.csv", type: "file", content: DATA_CSV },
  ];
}

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My WHYTRL Project</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="hero">
    <h1>Hello from WHYTRL Code</h1>
    <p>Edit this page, then press Preview to see it live.</p>
    <button id="greetBtn">Say hello</button>
    <p id="message"></p>
  </main>
  <script src="script.js"></script>
</body>
</html>
`;

const STYLE_CSS = `body {
  margin: 0;
  font-family: system-ui, sans-serif;
  background: #0b1220;
  color: #e6edf7;
}

.hero {
  max-width: 640px;
  margin: 12vh auto;
  padding: 2rem;
  text-align: center;
}

button {
  background: #2563eb;
  color: white;
  border: 0;
  border-radius: 8px;
  padding: 0.6rem 1.2rem;
  cursor: pointer;
}
`;

const SCRIPT_JS = `// Press Run to execute this file in the Output panel.

function greet(name) {
  return "Hello, " + name + "!";
}

const answer = 6 * 7;
console.log(greet("WHYTRL"));
console.log("The answer is", answer);

if (typeof document !== "undefined") {
  const btn = document.getElementById("greetBtn");
  const message = document.getElementById("message");
  if (btn && message) {
    btn.addEventListener("click", () => {
      message.textContent = greet("world");
    });
  }
}
`;

const MAIN_PY = `# Press Run — Python executes right here in your browser.
# (First run downloads the Python runtime once; standard library only.)


def greet(name: str) -> str:
    return f"Hello, {name}!"


if __name__ == "__main__":
    print(greet("WHYTRL"))
`;

const MAIN_CPP = `// C++ files can be edited here.
// To run this file, download it and compile: g++ main.cpp -o main && ./main

#include <iostream>
#include <string>

std::string greet(const std::string& name) {
    return "Hello, " + name + "!";
}

int main() {
    std::cout << greet("WHYTRL") << std::endl;
    return 0;
}
`;

const README_MD = `# My WHYTRL Project

Welcome to **WHYTRL Code** — a code editor by WHYTRL.

- Press **Ctrl+Shift+P** for the command palette, **Ctrl+K** for inline edit
- Run JavaScript with the **Run** button
- Preview HTML/Markdown with **Preview**
- Python: press Run to execute it in the browser
- C++: download the file to compile it on your computer
`;

const PACKAGE_JSON = `{
  "name": "my-whytrl-project",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "start": "run script.js",
    "test": "run-tests",
    "files": "ls"
  }
}
`;

const SCRIPT_TEST = `// Example tests — open the Tests panel (🧪) and press "Run all".
// WHYTRL Code test runner: test(name, fn) + expect(value).toBe(...)

function greet(name) {
  return "Hello, " + name + "!";
}

test("greet says hello", () => {
  expect(greet("WHYTRL")).toBe("Hello, WHYTRL!");
});

test("the answer is 42", () => {
  expect(6 * 7).toBe(42);
});

test("arrays contain items", () => {
  expect(["why", "how"]).toContain("why");
});
`;

const DATA_JSON = `{
  "product": "WHYTRL Code",
  "version": "3.0.0",
  "family": ["Cyberlocked", "FIDARAR AI", "FIDARAR Business"],
  "features": {
    "agentModes": ["Ask", "Plan", "Agent"],
    "debugger": true,
    "sourceControl": "local"
  }
}
`;

const DATA_CSV = `name,role,city
WHYTRL,Technology,Dhaka
Cyberlocked,Security,Dhaka
FIDARAR AI,Artificial Intelligence,Dhaka
`;
