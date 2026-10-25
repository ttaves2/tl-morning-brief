// Checks category grouping used by the home-page renderer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function("window", readFileSync(new URL("../public/story-groups.js", import.meta.url), "utf8"))(window);

const stories = [
  { url: "a", category: "ai" },
  { url: "s1", category: "security" },
  { url: "other", category: "other" },
  { url: "s2", category: "security" },
  { url: "d", category: "dotnet" },
];
const groups = window.groupStories(stories, ["security", "dotnet", "angular", "azure", "ai"]);

assert.deepEqual(groups.map(([category]) => category), ["security", "dotnet", "ai", "other"]);
assert.deepEqual(groups[0][1].map(story => story.url), ["s1", "s2"]);
assert.deepEqual(groups.at(-1)[1].map(story => story.url), ["other"]);

const filtered = stories.filter(story => story.category === "security");
assert.deepEqual(window.groupStories(filtered, ["security", "dotnet", "angular", "azure", "ai"]), [
  ["security", filtered],
]);
assert.deepEqual(window.groupStories([], ["security"]), []);

console.log("story grouping OK — known order, unknown categories, filtered and empty lists");