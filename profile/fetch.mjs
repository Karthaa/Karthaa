// Reads public GitHub data for the user in config.json and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without one it prints a message and exits cleanly, and the cards use sample data.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, "config.json"), "utf8"));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log("No GITHUB_TOKEN set, so nothing was fetched. The cards will show sample data.");
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

const userQuery = `query($login: String!) {
  user(login: $login) {
    login name createdAt
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

const repoQuery = `query($login: String!, $after: String) {
  user(login: $login) {
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100, after: $after) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
      }
    }
  }
}`;

const { user } = await gql(userQuery, { login: config.username });
if (!user) throw new Error(`No GitHub user called ${config.username}`);

let after = null;
const repos = [];
let repoCount = 0;
do {
  const data = await gql(repoQuery, { login: config.username, after });
  const page = data.user.repositories;
  repoCount = page.totalCount;
  repos.push(...page.nodes);
  after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (after);

const languages = {};
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    languages[edge.node.name] = (languages[edge.node.name] ?? 0) + edge.size;
  }
}

const cc = user.contributionsCollection;
const days = cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays);

const out = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  stats: {
    commits: cc.totalCommitContributions,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.reduce((sum, r) => sum + r.stargazerCount, 0),
    repos: repoCount,
    followers: user.followers.totalCount,
  },
  languages,
  calendar: {
    total: cc.contributionCalendar.totalContributions,
    days: days.map((d) => ({ date: d.date, count: d.contributionCount })),
  },
};

const file = join(here, "data", "github.json");
await mkdir(dirname(file), { recursive: true });
await writeFile(file, JSON.stringify(out, null, 2));
console.log(`Saved ${file}: ${repos.length} repos, ${days.length} days, ${out.calendar.total} contributions.`);
