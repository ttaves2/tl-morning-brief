# Service Bus fixtures

`azure-cli-recordings.json` holds real Azure responses recorded by the Azure CLI's test suite: Azure/azure-cli (MIT licence,
Copyright (c) Microsoft Corporation) at commit 1dd7524, from
`src/azure-cli/azure/cli/command_modules/servicebus/tests/latest/recordings/test_sb_queue.yaml` and `test_sb_subscription.yaml`.
The last response for each entity is kept; subscription IDs are the recordings' own zeros. The file's `_source` field says the same.
Used by `scripts/test-servicebus-tools.mjs`.
