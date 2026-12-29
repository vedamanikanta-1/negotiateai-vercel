const { createClient } = require('@supabase/supabase-js');
const { GoogleGenAI } = require('@google/genai');

module.exports = async function handler(req, res) {
  const adminKey = process.env.ADMIN_SECRET_KEY;
  const providedKey = req.headers['x-admin-key'];

  if (!adminKey || providedKey !== adminKey) {
    return res.status(401).json({ error: 'Unauthorized: Invalid admin secret key.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ error: 'Missing Supabase environment variables.' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // GET: List all pending submissions
  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('payment_submissions')
      .select('id, utr, mobile, email, profile, status, created_at')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }
    return res.status(200).json({ submissions: data || [] });
  }

  // POST: Verify UTR, generate Gemini report, and save to Supabase
  if (req.method === 'POST') {
    try {
      const { utr } = req.body || {};
      if (!utr) {
        return res.status(400).json({ error: 'UTR is required.' });
      }

      const { data: row, error: fetchError } = await supabase
        .from('payment_submissions')
        .select('*')
        .eq('utr', String(utr).trim())
        .single();

      if (fetchError || !row) {
        return res.status(404).json({ error: 'Submission not found.' });
      }

      const p = row.profile || {};
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

      const prompt = `You are an expert Indian IT compensation & salary negotiation advisor.
Generate a comprehensive salary negotiation report for this candidate:
- Job Title: ${p.jobTitle || 'Software Engineer'}
- Experience: ${p.experience || '0-1 years'}
- Skills: ${p.skills || 'Not specified'}
- Location: ${p.location || 'Bangalore'}
- Current Salary: ${p.currentSalary || 'Not disclosed'}

Return ONLY valid JSON (no markdown, no backticks) matching this exact schema:
{
  "companies": [
    { "company": "Company Name", "range": "₹X LPA - ₹Y LPA", "notes": "Short note on compensation/role" }
  ],
  "opening": "Word-for-word opening statement when receiving an offer",
  "whenAsked": "Word-for-word response when HR asks expected salary",
  "counterOffer": "Word-for-word script to counter a low offer",
  "closing": "Word-for-word closing statement to lock in the revised offer",
  "evaluation": "Detailed offer evaluation & market positioning paragraph",
  "actionPlan": ["Step 1...", "Step 2...", "Step 3...", "Step 4..."],
  "redFlags": ["Red flag 1...", "Red flag 2...", "Red flag 3..."],
  "skillsToAdd": ["High-ROI Skill 1...", "High-ROI Skill 2...", "High-ROI Skill 3..."]
}
Include 6 realistic Indian & global product/service companies hiring in ${p.location || 'India'}.`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-lite',
        contents: prompt,
        config: { responseMimeType: 'application/json' }
      });

      const rawText = response.text.replace(/```json|```/g, '').trim();
      const reportJson = JSON.parse(rawText);

      const { error: updateError } = await supabase
        .from('payment_submissions')
        .update({ status: 'verified', report: reportJson })
        .eq('utr', row.utr);

      if (updateError) {
        return res.status(500).json({ error: `Failed to save report: ${updateError.message}` });
      }

      return res.status(200).json({ success: true, utr: row.utr });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to verify and generate report.' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
