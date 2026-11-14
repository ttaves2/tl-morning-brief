# Sources

Unchanged copies of real ARM templates (MIT); JSON has no comments, so the sources are recorded here.

- `quickstart-front-door.json`: Azure/azure-quickstart-templates,
  `quickstarts/microsoft.web/webapp-multi-region-front-door/azuredeploy.json` at 7eb06a1456463338ef2074ceca9c56e7af2492c3. Two web apps
  that accept only Front Door traffic on the main site but leave the scm (Kudu) site unrestricted.
- `power-skills-helloworld.json`: Azure-Samples/azure-search-power-skills, `Template/HelloWorld/azuredeploy.json` at
  9eed2c4f12cf793bd219bed1060eb1efea2768dd. A function app on runtime ~2 with an account-key storage connection.
- `jfk-files.json`: microsoft/AzureSearch_JFK_Files, `azuredeploy.json` at cf28e4c08d935dbf024bdac3fc2c43d14d910fe0. A web app without
  httpsOnly and a function app on ~2.
