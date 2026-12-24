export type RuntimeDataLoadState = "error" | "loading" | "ready";

export type RuntimeDataState<TRuntime> = {
  errorMessage: string;
  loadState: RuntimeDataLoadState;
  runtime: TRuntime | null;
};
