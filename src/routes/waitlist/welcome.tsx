import { createFileRoute, redirect } from "@tanstack/react-router";

// The waitlist has closed; links in old emails open the home page.
export const Route = createFileRoute("/waitlist/welcome")({
  beforeLoad: () => { throw redirect({ to: "/", statusCode: 301 }); },
});
