import { House, SearchX } from '../../components/ui/symbols.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { StatusMessage } from '../../components/ui/StatusMessage.jsx';

export function NotFoundPage() {
  return (
    <StatusMessage
      as="main"
      fullPage
      icon={SearchX}
      code="404"
      title="Page not found"
      action={
        <LinkButton to="/" variant="primary" icon={House}>
          Go to home page
        </LinkButton>
      }
    >
      The page you are looking for does not exist.
    </StatusMessage>
  );
}
