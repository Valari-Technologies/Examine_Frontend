import Layout from '../components/Layout';
import BankManager from './BankManager';

/**
 * The bank on a page of its own. Not linked from the navigation — the bank is
 * reached from an exam's Questions tab — but kept so an old link still works.
 */
export default function QuestionBank() {
  return (
    <Layout>
      <h1>Question bank</h1>
      <p className="ex-lede mt-2">
        Subjects, chapters and their questions. Upload a CSV subject-wise or chapter-wise.
      </p>
      <div className="mt-6">
        <BankManager />
      </div>
    </Layout>
  );
}
