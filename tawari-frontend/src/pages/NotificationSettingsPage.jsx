import { Navigate } from 'react-router-dom'

// إعدادات الإشعارات بقت نافذة جوه صفحة الحساب (زي Figma)
export default function NotificationSettingsPage() {
  return <Navigate to="/account?m=notify" replace />
}
