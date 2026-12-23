import { SocialLink } from "./social-link";
const emptyFeeds: Record<string, [string, string, string]> = {
  home: ["Find your community", "Choose your interests", "groups"],
  following: ["No posts from people you follow yet", "Find people", "discover"],
  nearby: ["No posts nearby yet", "Explore the community", "discover"],
  saved: ["Your saved posts will appear here", "Explore posts", "home"],
  profile: ["Share your first post", "Create a post", "create"],
  member: ["No public posts yet", "Discover people", "discover"],
  post: ["This post is unavailable", "Back to Home", "home"],
  trending: ["No trending posts yet", "Browse communities", "groups"],
  discover: ["No matching posts yet", "Explore topics", "groups"]
};

export function FeedEmpty({ view, term }: { view: string; term: string }) {
  const [title, action, destination] = emptyFeeds[view] ?? [
    "No matching posts yet", "Start the conversation", "create&q=" + encodeURIComponent(term)
  ];
  return (
    <section aria-label="Feed suggestions">
      <h2>{title}</h2>
      <SocialLink href={`?view=${destination}`}>{action} →</SocialLink>
      {view === "home" && (
        <>
          <SocialLink href="?view=discover">Discover people and topics →</SocialLink>
          <SocialLink href="?view=create">Create a post →</SocialLink>
        </>
      )}
      {view === "following" && <SocialLink href="?view=groups">Explore communities →</SocialLink>}
      {view === "discover" && term && <SocialLink href="?view=discover">Clear search →</SocialLink>}
    </section>
  );
}
