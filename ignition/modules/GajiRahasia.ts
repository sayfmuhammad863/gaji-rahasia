import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

export default buildModule('GajiRahasiaModule', (m) => {
  const gajiRahasia = m.contract('GajiRahasia');

  return { gajiRahasia };
});
