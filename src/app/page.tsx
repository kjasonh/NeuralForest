import App from '@/components/App'
import { EARLY_LIBRARY_SCRIPT } from '@/lib/documents/early'

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: EARLY_LIBRARY_SCRIPT }} />
      <App />
    </>
  )
}
