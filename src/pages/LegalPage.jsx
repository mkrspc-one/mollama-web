import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Page, Card, Typography } from '@components/Components';
import privacy from '../legal/privacy-policy.md?raw';
import terms from '../legal/terms-of-service.md?raw';

const PAGES = { privacy, terms };

export const LegalPage = ({ which }) => (
    <Page layout="flex" justify="center">
        <Card layout="flex-column" padding="xl" width="100%" maxWidth="820px">
            <Typography as="div" size="sm"><ReactMarkdown remarkPlugins={[remarkGfm]}>{PAGES[which]}</ReactMarkdown></Typography>
        </Card>
    </Page>
);

export default LegalPage;
