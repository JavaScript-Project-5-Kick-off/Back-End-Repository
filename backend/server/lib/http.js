const wrap = fn => (req, res) => fn(req, res).catch(err => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

module.exports = { wrap };
