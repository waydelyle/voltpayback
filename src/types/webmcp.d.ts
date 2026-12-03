// WebMCP imperative API types (W3C WebML CG draft, 2 Dec 2026).
// Tools register on `document.modelContext` and unregister by aborting the
// AbortSignal passed to `registerTool`. `navigator.modelContext`,
// `provideContext`, `clearContext` and `unregisterTool` were removed from the spec.
import "react";

export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean;
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
  debugging?: boolean;
}

export interface WebMcpExecuteOptions {
  signal: AbortSignal;
}

export interface WebMcpToolDefinition<
  TInput extends Record<string, unknown> = Record<string, unknown>,
  TOutput = unknown,
> {
  name: string;
  title?: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: WebMcpToolAnnotations;
  execute: (
    input: TInput,
    options: WebMcpExecuteOptions,
  ) => TOutput | Promise<TOutput>;
}

export interface WebMcpRegisterToolOptions {
  signal?: AbortSignal;
  exposedTo?: string[];
}

export interface ModelContext extends EventTarget {
  registerTool(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tool: WebMcpToolDefinition<any, any>,
    options?: WebMcpRegisterToolOptions,
  ): Promise<undefined>;
  waitForToolsUntil?: (promise: Promise<unknown>) => void;
}

export interface WebMcpSubmitEvent extends SubmitEvent {
  readonly agentInvoked?: boolean;
  respondWith?: (response: Promise<unknown>) => void;
}

declare global {
  interface Document {
    readonly modelContext?: ModelContext;
  }
}

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
    /** Must pass "" (empty string), NOT boolean true, so React emits the attribute. */
    toolautosubmit?: "";
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface InputHTMLAttributes<T> {
    toolparamdescription?: string;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface SelectHTMLAttributes<T> {
    toolparamdescription?: string;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface TextareaHTMLAttributes<T> {
    toolparamdescription?: string;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface FieldsetHTMLAttributes<T> {
    toolparamdescription?: string;
  }
}
