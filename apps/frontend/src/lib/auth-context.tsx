'use client'
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { apiClient } from './api-client';
import { useRouter } from 'next/navigation';


export type User = {
  id: number;
  nombre: string;
  correo: string;
  rol: 'CIUDADANO' | 'ADMINISTRADOR' | 'REFUGIO' | 'VETERINARIA';
  estadoAprobacion: string;
  correoVerificado: boolean;
};

interface AuthContextProps {
  user: User | null;
  loading: boolean;
  sessionError: 'unavailable' | 'denied' | null;
  logout: () => Promise<void>;
  refreshUser: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextProps>({
  user: null,
  loading: true,
  sessionError: null,
  logout: async () => {},
  refreshUser: async () => false,
});

export const AuthProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<AuthContextProps['sessionError']>(null);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    setLoading(true);
    setSessionError(null);
    try {
      const response = await apiClient.get<User>('/usuarios/me', { timeout: 8000 });
      setUser(response.data);
      return true;
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status === 401 || status === 403) {
        setUser(null);
        setSessionError(status === 403 ? 'denied' : null);
      } else {
        setSessionError('unavailable');
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = async () => {
    try {
      await apiClient.post('/usuarios/logout');
    } catch {
      // Se limpia el estado local aunque falle la petición.
    } finally {
      setUser(null);
      setSessionError(null);
      router.push('/login');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionError,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
