# Changelog

## 0.1.0

First version of Beecomb Agents, based on Agent Flow 0.9.7.

- Claude and the local models that it launches with `opencode run` share one honeycomb
- Every agent shows its logo, model, effort, context, cost, RAM and CPU
- Agents are grouped by role; click one to focus it with its tools around it
- Machine panel: CPU, RAM, GPU, temperatures and the last 10 minutes of RAM and GPU
- Message feed, project tasks from `TASKS.md`, legend and session picker
- Finished agents and tools leave after 10 seconds; the cost counts the whole session
- The whole interface in Spanish or English
- Relaunch a stuck agent or command from the panel
- Finds what got stuck and relaunches it by itself, up to 3 times; a switch turns it off
- Shows which agent has each project task, and relaunches it
- Removed from Agent Flow: its usage telemetry, demo scenarios and Next.js development server
