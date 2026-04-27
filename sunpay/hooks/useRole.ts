import { createContext, useContext } from 'react';

export type UserRole = 'user' | 'merchant' | 'pending_merchant' | null;

interface RoleContextType {
  role: UserRole;
  sunpayId: string;
  businessName: string;
  dailyLimit: number | null;
  refreshRole: () => void;
}

export const RoleContext = createContext<RoleContextType>({
  role: null,
  sunpayId: '',
  businessName: '',
  dailyLimit: null,
  refreshRole: () => {},
});

export const useRole = () => useContext(RoleContext);
