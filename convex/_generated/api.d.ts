/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as convo from "../convo.js";
import type * as crons from "../crons.js";
import type * as findings from "../findings.js";
import type * as http from "../http.js";
import type * as lib from "../lib.js";
import type * as pipeline from "../pipeline.js";
import type * as pipelineData from "../pipelineData.js";
import type * as prompts from "../prompts.js";
import type * as repos from "../repos.js";
import type * as runnerAssets from "../runnerAssets.js";
import type * as runs from "../runs.js";
import type * as sprites from "../sprites.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  convo: typeof convo;
  crons: typeof crons;
  findings: typeof findings;
  http: typeof http;
  lib: typeof lib;
  pipeline: typeof pipeline;
  pipelineData: typeof pipelineData;
  prompts: typeof prompts;
  repos: typeof repos;
  runnerAssets: typeof runnerAssets;
  runs: typeof runs;
  sprites: typeof sprites;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
