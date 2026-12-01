# Why OwlChat exists

The reason this app exists is kind of funny. My family needs AI, but not
enough to pay for it.

They use it for work reports, mostly. The thing is, it comes in weird bursts.
Every 3 or 4 months there's one horrible week where reports pile up and
everyone's stuck making documents all day, and then... nothing, for months.
And since ChatGPT charges the same whether you use it every day or once a
season, when I told them "just subscribe, it'll help," they said no. And I get
it. Paying monthly for one week of work every few months is a bad deal.

Me, I'm the opposite. I use AI all day for my own work and I pay for two
subscriptions, OpenCode Go and CommandCode Goat. And here's the weird part:
even when the month is almost over, my limits still have plenty left. That
leftover just expires, every month, while my family avoids AI entirely because
to them it's just money burned.

One day it hit me that these two things are connected. I've got spare capacity
sitting there every month, and they need AI for one week out of twelve. So
what if the leftover limits went to them instead? They'd use an app I build,
hooked up to my existing subscription. They pay nothing. I only lose the
weekends it took to build.

Extra context that's kind of relevant: right around then I'd just deleted
LibreChat from my laptop. Completely. It never fit how I work. Then I tried
Open WebUI and bailed after like five minutes because I was drowning in
settings. So when this idea came along, I was already in
"fine, I'll build it myself" mode.

The three rules come straight from that story:

1. Keep it light. One small VPS (2 vCPU, 2 GB RAM), one container, SQLite. If
   this ever needs a beefier server, I messed up somewhere.
2. Keep maintenance boring. Update dependencies, manage users, rotate the API
   key. That's the entire list.
3. Build only what my family needs. I create their accounts, spending shows as
   real money instead of tokens, and the document tools have to survive their
   report weeks. Anything else goes through MCP.

The boring-but-thorough version, with goals, non-goals, and how this project
fails even if it technically works, lives in the
[design spec](superpowers/specs/2026-11-28-owlchat-design.md).
