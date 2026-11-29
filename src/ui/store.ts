import type { AccountActions, AccountState } from './state/account';
import { accountActions, useAccountStore } from './state/account';
import type {
  AccountToDisplayActions,
  AccountToDisplayState,
} from './state/accountToDisplay';
import {
  accountToDisplayActions,
  useAccountToDisplayStore,
} from './state/accountToDisplay';
import type {
  AddressManagementActions,
  AddressManagementState,
} from './state/addressManagement';
import {
  addressManagementActions,
  useAddressManagementStore,
} from './state/addressManagement';
import type { ChainsActions, ChainsState } from './state/chains';
import { chainsActions, useChainsStore } from './state/chains';
import { createSelectorStore } from './state/createStore/createSelectorStore';
import { initializeUIStore } from './state/initializeUIStore';
import type { PreferenceActions, PreferenceState } from './state/preference';
import { preferenceActions, usePreferenceStore } from './state/preference';

export type RabbyDispatch = {
  account: AccountActions;
  accountToDisplay: AccountToDisplayActions;
  addressManagement: AddressManagementActions;
  chains: ChainsActions;
  preference: PreferenceActions;
};

export type RabbyRootState = {
  account: AccountState;
  accountToDisplay: AccountToDisplayState;
  addressManagement: AddressManagementState;
  chains: ChainsState;
  preference: PreferenceState;
};

const rabbyDispatch: RabbyDispatch = {
  account: accountActions,
  accountToDisplay: accountToDisplayActions,
  addressManagement: addressManagementActions,
  chains: chainsActions,
  preference: preferenceActions,
};

initializeUIStore();

const useCombinedStore = createSelectorStore<RabbyRootState>()(() => ({
  account: useAccountStore.getState(),
  accountToDisplay: useAccountToDisplayStore.getState(),
  addressManagement: useAddressManagementStore.getState(),
  chains: useChainsStore.getState(),
  preference: usePreferenceStore.getState(),
}));

useAccountStore.subscribe((account) => {
  useCombinedStore.setState({ account });
});
useAccountToDisplayStore.subscribe((accountToDisplay) => {
  useCombinedStore.setState({ accountToDisplay });
});
useAddressManagementStore.subscribe((addressManagement) => {
  useCombinedStore.setState({ addressManagement });
});
useChainsStore.subscribe((chains) => {
  useCombinedStore.setState({ chains });
});
usePreferenceStore.subscribe((preference) => {
  useCombinedStore.setState({ preference });
});

export const useRabbyDispatch = () => rabbyDispatch;

/**
 * Compares the selected value with Object.is. A selector that builds a new
 * object or array on every call re-renders its component on every update of
 * any store merged into useCombinedStore; wrap those in `useShallow`
 * (zustand/react/shallow).
 */
export const useRabbySelector = <Selected>(
  selector: (state: RabbyRootState) => Selected
) => useCombinedStore(selector);
