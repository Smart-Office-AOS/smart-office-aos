import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

// Bağlantıdaki ?token= değerini bir kez okur ve adres çubuğundan siler (geçmişte, ekran
// görüntüsünde ya da Referer başlığında görünmesin diye).
export function useTokenFromUrl() {
  const location = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => new URLSearchParams(location.search).get('token') ?? '')

  useEffect(() => {
    if (location.search) navigate(location.pathname, { replace: true })
  }, [location.pathname, location.search, navigate])

  return token
}
