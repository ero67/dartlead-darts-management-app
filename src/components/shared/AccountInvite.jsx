import React from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, UserPlus } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

// Signed-out visitor: create an account or log in, then come back to `from`.
export function AccountInvite({ hint, from }) {
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">{hint}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigate('/login', { state: { from, signUp: true } })}>
            <UserPlus />
            {t('auth.createAccount')}
          </Button>
          <Button variant="outline" onClick={() => navigate('/login', { state: { from } })}>
            <UserCheck />
            {t('registration.loginToRegister')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
