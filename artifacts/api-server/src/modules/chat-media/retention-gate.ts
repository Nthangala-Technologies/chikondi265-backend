export function shouldRunChatMediaExpirationDryRun(input: {
  environment: string | undefined;
  liveRequested: boolean;
  dryRunCompleted: boolean;
}): boolean {
  return input.environment !== "production"
    || !input.liveRequested
    || !input.dryRunCompleted;
}
