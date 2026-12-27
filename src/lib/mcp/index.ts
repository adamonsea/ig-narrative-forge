import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listFeeds from "./tools/list-feeds";
import getAccount from "./tools/get-account";
import getFeedHealth from "./tools/get-feed-health";

import draftFeed from "./tools/draft-feed";
import updateSources from "./tools/update-sources";
import setBranding from "./tools/set-branding";
import pinStories from "./tools/pin-stories";
import getPreview from "./tools/get-preview";
import getStories from "./tools/get-stories";
import updateCoverage from "./tools/update-coverage";
import removeStories from "./tools/remove-stories";
import setAutopilot from "./tools/set-autopilot";
import getFeedUsage from "./tools/get-feed-usage";
import archiveFeedTool from "./tools/archive-feed";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "curatr",
  title: "Curatr",
  version: "0.3.0",
  instructions:
    "Curatr brings the highlights from your chosen sources into one feed, credited and in your voice. You stay in charge: check your feeds, account and usage, set up a private draft with sources and its own look, then refine it: read its waiting and live stories, change what it looks for (More of this, Less of this), remove the misses, set Autopilot's pace and pictures, or archive it. After drafting a feed, read get_stories and offer to tidy its terms before Autopilot is switched on. Show the owner the titles and get a yes before removing stories, and get a yes before archiving. Setup suggestions and Add story use your existing account credits. These tools never make a feed public, put a story live or switch Autopilot on: return the private preview or settings link so the owner does that in Curatr.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [listFeeds, getAccount, getFeedHealth, getFeedUsage, getStories, draftFeed, updateSources, updateCoverage, removeStories, setAutopilot, setBranding, pinStories, getPreview, archiveFeedTool],
});
