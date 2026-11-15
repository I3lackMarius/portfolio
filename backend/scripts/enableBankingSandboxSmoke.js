import process from 'node:process';
import {
  loadEnableBankingConfiguration,
} from '../life/finance/banking/configuration.js';
import {
  createEnableBankingClient,
} from '../life/finance/banking/providerClient.js';

if (process.argv[2] !== '--run-sandbox') {
  console.error(
    'No provider request was made. Pass --run-sandbox to explicitly perform the AIS Sandbox smoke check.',
  );
  process.exitCode = 2;
} else {
  try {
    if (
      process.env.ENABLE_BANKING_ENABLED !== 'true' ||
      process.env.ENABLE_BANKING_ENVIRONMENT !== 'SANDBOX'
    ) {
      throw new Error('ENABLE_BANKING_SANDBOX_ENVIRONMENT_REQUIRED');
    }
    const config = await loadEnableBankingConfiguration();
    if (!config.enabled || !config.configured) {
      throw new Error('ENABLE_BANKING_SANDBOX_CONFIGURATION_UNAVAILABLE');
    }
    const client = createEnableBankingClient({
      configuration: async () => config,
    });
    const [application, catalog] = await Promise.all([
      client.getApplication(),
      client.listAspsps(),
    ]);
    if (
      application.environment !== 'SANDBOX' ||
      !application.services.includes('AIS')
    ) {
      throw new Error('ENABLE_BANKING_SANDBOX_APPLICATION_INVALID');
    }

    console.log(
      JSON.stringify(
        {
          environment: application.environment,
          active: application.active,
          aisAvailable: application.services.includes('AIS'),
          aspspCount: catalog.aspsps.length,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(
      `Enable Banking Sandbox check failed: ${
        typeof error?.code === 'string'
          ? error.code
          : error instanceof Error
            ? error.message
            : 'ENABLE_BANKING_SANDBOX_CHECK_FAILED'
      }`,
    );
    process.exitCode = 1;
  }
}
