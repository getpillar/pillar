export const processWebhook = async (
  provider: string,
  signature: string | string[] | undefined,
  body: any,
  logger: any,
) => {
  if (!signature) {
    logger.warn(`Webhook received from ${provider} without signature.`);
  }

  logger.info(`Received webhook from ${provider}: ${JSON.stringify(body)}`);

  return { data: { received: true } };
};
