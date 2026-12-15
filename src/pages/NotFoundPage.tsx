import { Link } from 'react-router'
import { PageTitle } from '../ui/components'

export function NotFoundPage({ message = 'Cette page n’existe pas.' }: { message?: string }) {
  return (
    <>
      <PageTitle subtitle={message}>Introuvable</PageTitle>
      <Link to="/" className="text-sky-400 hover:underline">
        Retour à mes objectifs
      </Link>
    </>
  )
}
