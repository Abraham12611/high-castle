import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// Safety net: a run that is still going after 40 minutes is failed and its Sprite deleted.
crons.interval("reap stuck runs", { minutes: 10 }, internal.pipeline.reap, {});
export default crons;
