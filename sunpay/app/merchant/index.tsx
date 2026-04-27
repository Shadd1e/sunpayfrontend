import { useRouter } from 'expo-router';
import { useEffect } from 'react';

export default function MerchantIndex() {
  const router = useRouter();
  useEffect(() => { router.replace('/(tabs)/merchant'); }, []);
  return null;
}
