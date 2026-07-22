import type { CodeGraph, GraphNode, GraphEdge } from '@/types/graph'

// A hand-authored sample graph for a fictional `nanoformer` repo: a small,
// readable Transformer implementation. It conforms exactly to the backend
// schema (BACKEND.md) so the UI is built and demoed against realistic data
// long before the real Python pipeline exists. It exercises every UI state:
// all three levels, multi-step drill paths, colored cross-package edges at the
// system level, and leaf functions with real source for the side panel.

const nodes: GraphNode[] = [
  // ── Level 0: packages ────────────────────────────────────────────────────
  {
    id: 'tokenizer',
    name: 'tokenizer',
    type: 'package',
    level: 0,
    parent: null,
    package_color: 'tokenizer',
    description:
      'Turns raw text into integer token-id sequences and back. Owns the byte-pair-encoding merge logic and the vocabulary lookup tables.',
    source_file: 'tokenizer/',
    source_line_start: 0,
    source_line_end: 0,
    source_code: '',
    children: ['tokenizer.bpe', 'tokenizer.vocab'],
  },
  {
    id: 'model',
    name: 'model',
    type: 'package',
    level: 0,
    parent: null,
    package_color: 'model',
    description:
      'The Transformer network itself: token + positional embeddings, stacked self-attention blocks, feed-forward layers, and the final projection to vocabulary logits.',
    source_file: 'model/',
    source_line_start: 0,
    source_line_end: 0,
    source_code: '',
    children: [
      'model.embeddings',
      'model.attention',
      'model.transformer_block',
      'model.feed_forward',
      'model.output',
    ],
  },
  {
    id: 'training',
    name: 'training',
    type: 'package',
    level: 0,
    parent: null,
    package_color: 'training',
    description:
      'The optimization loop: batches data through the model, computes cross-entropy loss against targets, and steps the Adam optimizer to update weights.',
    source_file: 'training/',
    source_line_start: 0,
    source_line_end: 0,
    source_code: '',
    children: ['training.loop', 'training.loss', 'training.optimizer'],
  },
  {
    id: 'utils',
    name: 'utils',
    type: 'package',
    level: 0,
    parent: null,
    package_color: 'utils',
    description:
      'Shared plumbing: run configuration (model dimensions, hyperparameters) and checkpoint serialization used across every other package.',
    source_file: 'utils/',
    source_line_start: 0,
    source_line_end: 0,
    source_code: '',
    children: ['utils.config', 'utils.io'],
  },

  // ── Level 1: modules under `tokenizer` ───────────────────────────────────
  {
    id: 'tokenizer.bpe',
    name: 'bpe.py',
    type: 'module',
    level: 1,
    parent: 'tokenizer',
    package_color: 'tokenizer',
    description:
      'Byte-pair-encoding codec. Greedily merges the most frequent adjacent symbol pairs to compress text into subword tokens, and reverses the process to decode.',
    source_file: 'tokenizer/bpe.py',
    source_line_start: 1,
    source_line_end: 80,
    source_code: 'class BPETokenizer:\n    def encode(self, text: str) -> list[int]: ...\n    def decode(self, ids: list[int]) -> str: ...',
    children: ['tokenizer.bpe.encode', 'tokenizer.bpe.decode', 'tokenizer.bpe._merge_pairs'],
  },
  {
    id: 'tokenizer.vocab',
    name: 'vocab.py',
    type: 'module',
    level: 1,
    parent: 'tokenizer',
    package_color: 'tokenizer',
    description:
      'The vocabulary: the bidirectional map between subword token strings and the integer ids the model consumes.',
    source_file: 'tokenizer/vocab.py',
    source_line_start: 1,
    source_line_end: 44,
    source_code: 'def load_vocab(path: str) -> dict[str, int]: ...',
    children: ['tokenizer.vocab.load_vocab', 'tokenizer.vocab.token_to_id', 'tokenizer.vocab.id_to_token'],
  },

  // ── Level 1: modules under `model` ───────────────────────────────────────
  {
    id: 'model.embeddings',
    name: 'embeddings.py',
    type: 'module',
    level: 1,
    parent: 'model',
    package_color: 'model',
    description:
      'Maps token ids to dense vectors and injects positional information so the otherwise order-agnostic attention layers know where each token sits in the sequence.',
    source_file: 'model/embeddings.py',
    source_line_start: 1,
    source_line_end: 52,
    source_code: 'def token_embedding(ids, weight): ...\ndef positional_encoding(seq_len, d_model): ...',
    children: ['model.embeddings.token_embedding', 'model.embeddings.positional_encoding'],
  },
  {
    id: 'model.attention',
    name: 'attention.py',
    type: 'module',
    level: 1,
    parent: 'model',
    package_color: 'model',
    description:
      'Multi-head self-attention: projects the input into queries, keys, and values, scores token-to-token relevance, and recombines the per-head results.',
    source_file: 'model/attention.py',
    source_line_start: 1,
    source_line_end: 96,
    source_code: 'def multi_head_attention(x, n_heads): ...',
    children: [
      'model.attention.project_qkv',
      'model.attention.scaled_dot_product_attention',
      'model.attention.combine_heads',
      'model.attention.multi_head_attention',
    ],
  },
  {
    id: 'model.transformer_block',
    name: 'transformer_block.py',
    type: 'module',
    level: 1,
    parent: 'model',
    package_color: 'model',
    description:
      'One Transformer layer: wraps self-attention and the feed-forward network, each followed by a residual connection and layer normalization.',
    source_file: 'model/transformer_block.py',
    source_line_start: 1,
    source_line_end: 60,
    source_code: 'def transformer_block(x): ...\ndef add_and_norm(x, sublayer_out): ...',
    children: ['model.transformer_block.transformer_block', 'model.transformer_block.add_and_norm'],
  },
  {
    id: 'model.feed_forward',
    name: 'feed_forward.py',
    type: 'module',
    level: 1,
    parent: 'model',
    package_color: 'model',
    description:
      'The position-wise feed-forward network: two linear layers with a non-linearity, applied identically to every position in the sequence.',
    source_file: 'model/feed_forward.py',
    source_line_start: 1,
    source_line_end: 28,
    source_code: 'def feed_forward(x, w1, w2): ...',
    children: ['model.feed_forward.feed_forward'],
  },
  {
    id: 'model.output',
    name: 'output.py',
    type: 'module',
    level: 1,
    parent: 'model',
    package_color: 'model',
    description:
      'The model head: projects final hidden states onto the vocabulary and turns the resulting logits into a probability distribution over next tokens.',
    source_file: 'model/output.py',
    source_line_start: 1,
    source_line_end: 30,
    source_code: 'def project_to_vocab(h, w): ...\ndef softmax(logits): ...',
    children: ['model.output.project_to_vocab', 'model.output.softmax'],
  },

  // ── Level 1: modules under `training` ────────────────────────────────────
  {
    id: 'training.loop',
    name: 'loop.py',
    type: 'module',
    level: 1,
    parent: 'training',
    package_color: 'training',
    description:
      'The driver loop. Iterates epochs and batches, runs a forward/backward step on each, and periodically evaluates the model on held-out data.',
    source_file: 'training/loop.py',
    source_line_start: 1,
    source_line_end: 74,
    source_code: 'def train_epoch(model, data): ...',
    children: ['training.loop.train_epoch', 'training.loop.train_step', 'training.loop.evaluate'],
  },
  {
    id: 'training.loss',
    name: 'loss.py',
    type: 'module',
    level: 1,
    parent: 'training',
    package_color: 'training',
    description:
      'Computes the next-token cross-entropy loss between the model logits and the shifted target ids.',
    source_file: 'training/loss.py',
    source_line_start: 1,
    source_line_end: 24,
    source_code: 'def cross_entropy_loss(logits, targets): ...',
    children: ['training.loss.cross_entropy_loss'],
  },
  {
    id: 'training.optimizer',
    name: 'optimizer.py',
    type: 'module',
    level: 1,
    parent: 'training',
    package_color: 'training',
    description:
      'The Adam optimizer step and a warmup-then-decay learning-rate schedule that stabilizes early training.',
    source_file: 'training/optimizer.py',
    source_line_start: 1,
    source_line_end: 46,
    source_code: 'def adam_step(params, grads, state): ...',
    children: ['training.optimizer.adam_step', 'training.optimizer.lr_schedule'],
  },

  // ── Level 1: modules under `utils` ───────────────────────────────────────
  {
    id: 'utils.config',
    name: 'config.py',
    type: 'module',
    level: 1,
    parent: 'utils',
    package_color: 'utils',
    description:
      'Loads and validates the run configuration: model dimensions, head count, layer count, and training hyperparameters.',
    source_file: 'utils/config.py',
    source_line_start: 1,
    source_line_end: 38,
    source_code: 'def load_config(path: str) -> Config: ...',
    children: ['utils.config.load_config'],
  },
  {
    id: 'utils.io',
    name: 'io.py',
    type: 'module',
    level: 1,
    parent: 'utils',
    package_color: 'utils',
    description:
      'Serializes and restores model weights and optimizer state to and from checkpoint files on disk.',
    source_file: 'utils/io.py',
    source_line_start: 1,
    source_line_end: 42,
    source_code: 'def save_checkpoint(model, path): ...',
    children: ['utils.io.save_checkpoint', 'utils.io.load_checkpoint'],
  },

  // ── Level 2: functions under `model.attention` (the hero drill path) ─────
  {
    id: 'model.attention.project_qkv',
    name: 'project_qkv',
    type: 'function',
    level: 2,
    parent: 'model.attention',
    package_color: 'model',
    description:
      'Linearly projects the input sequence into query, key, and value tensors, then reshapes each into separate attention heads.',
    source_file: 'model/attention.py',
    source_line_start: 12,
    source_line_end: 24,
    signature: 'project_qkv(x: Tensor, w_qkv: Tensor, n_heads: int) -> tuple[Tensor, Tensor, Tensor]',
    source_code: `def project_qkv(x: Tensor, w_qkv: Tensor, n_heads: int):
    """Project x into per-head queries, keys and values."""
    batch, seq_len, d_model = x.shape
    qkv = x @ w_qkv                      # (batch, seq, 3 * d_model)
    q, k, v = qkv.chunk(3, dim=-1)
    head_dim = d_model // n_heads
    def split(t):
        return t.reshape(batch, seq_len, n_heads, head_dim).transpose(1, 2)
    return split(q), split(k), split(v)`,
    children: [],
  },
  {
    id: 'model.attention.scaled_dot_product_attention',
    name: 'scaled_dot_product_attention',
    type: 'function',
    level: 2,
    parent: 'model.attention',
    package_color: 'model',
    description:
      'The core attention operation. Scores every query against every key, scales and softmaxes to get weights, then takes the weighted sum of values.',
    source_file: 'model/attention.py',
    source_line_start: 27,
    source_line_end: 40,
    signature: 'scaled_dot_product_attention(q: Tensor, k: Tensor, v: Tensor, mask: Tensor | None) -> Tensor',
    source_code: `def scaled_dot_product_attention(q, k, v, mask=None):
    """Attention(Q, K, V) = softmax(QK^T / sqrt(d_k)) V."""
    d_k = q.shape[-1]
    scores = (q @ k.transpose(-2, -1)) / math.sqrt(d_k)
    if mask is not None:
        scores = scores.masked_fill(mask == 0, float("-inf"))
    weights = scores.softmax(dim=-1)
    return weights @ v`,
    children: [],
  },
  {
    id: 'model.attention.combine_heads',
    name: 'combine_heads',
    type: 'function',
    level: 2,
    parent: 'model.attention',
    package_color: 'model',
    description:
      'Concatenates the per-head attention outputs back into a single vector per token and applies the final output projection.',
    source_file: 'model/attention.py',
    source_line_start: 43,
    source_line_end: 52,
    signature: 'combine_heads(heads: Tensor, w_out: Tensor) -> Tensor',
    source_code: `def combine_heads(heads: Tensor, w_out: Tensor):
    """Merge head outputs and apply the output projection."""
    batch, n_heads, seq_len, head_dim = heads.shape
    merged = heads.transpose(1, 2).reshape(batch, seq_len, n_heads * head_dim)
    return merged @ w_out`,
    children: [],
  },
  {
    id: 'model.attention.multi_head_attention',
    name: 'multi_head_attention',
    type: 'function',
    level: 2,
    parent: 'model.attention',
    package_color: 'model',
    description:
      'Orchestrates a full multi-head self-attention pass: project into Q/K/V, run scaled dot-product attention per head, then recombine.',
    source_file: 'model/attention.py',
    source_line_start: 55,
    source_line_end: 66,
    signature: 'multi_head_attention(x: Tensor, weights: AttnWeights, n_heads: int, mask: Tensor | None) -> Tensor',
    source_code: `def multi_head_attention(x, weights, n_heads, mask=None):
    """Full multi-head self-attention block."""
    q, k, v = project_qkv(x, weights.w_qkv, n_heads)
    attended = scaled_dot_product_attention(q, k, v, mask)
    return combine_heads(attended, weights.w_out)`,
    children: [],
  },

  // ── Level 2: functions under `model.embeddings` ──────────────────────────
  {
    id: 'model.embeddings.token_embedding',
    name: 'token_embedding',
    type: 'function',
    level: 2,
    parent: 'model.embeddings',
    package_color: 'model',
    description: 'Looks up the learned embedding vector for each token id via a simple table index.',
    source_file: 'model/embeddings.py',
    source_line_start: 6,
    source_line_end: 12,
    signature: 'token_embedding(ids: Tensor, weight: Tensor) -> Tensor',
    source_code: `def token_embedding(ids: Tensor, weight: Tensor):
    """Map integer token ids to dense vectors."""
    return weight[ids]   # (batch, seq) -> (batch, seq, d_model)`,
    children: [],
  },
  {
    id: 'model.embeddings.positional_encoding',
    name: 'positional_encoding',
    type: 'function',
    level: 2,
    parent: 'model.embeddings',
    package_color: 'model',
    description:
      'Builds the fixed sinusoidal position signal that is added to token embeddings so attention can reason about order.',
    source_file: 'model/embeddings.py',
    source_line_start: 15,
    source_line_end: 28,
    signature: 'positional_encoding(seq_len: int, d_model: int) -> Tensor',
    source_code: `def positional_encoding(seq_len: int, d_model: int):
    """Classic sinusoidal positional encodings."""
    pos = torch.arange(seq_len).unsqueeze(1)
    i = torch.arange(0, d_model, 2)
    angle = pos / (10000 ** (i / d_model))
    pe = torch.zeros(seq_len, d_model)
    pe[:, 0::2] = torch.sin(angle)
    pe[:, 1::2] = torch.cos(angle)
    return pe`,
    children: [],
  },

  // ── Level 2: functions under `model.transformer_block` ───────────────────
  {
    id: 'model.transformer_block.transformer_block',
    name: 'transformer_block',
    type: 'function',
    level: 2,
    parent: 'model.transformer_block',
    package_color: 'model',
    description:
      'Runs one layer: self-attention then feed-forward, each wrapped in a residual add-and-norm.',
    source_file: 'model/transformer_block.py',
    source_line_start: 8,
    source_line_end: 20,
    signature: 'transformer_block(x: Tensor, layer: LayerWeights) -> Tensor',
    source_code: `def transformer_block(x: Tensor, layer: LayerWeights):
    """One Transformer layer."""
    attn = multi_head_attention(x, layer.attn, layer.n_heads)
    x = add_and_norm(x, attn)
    ff = feed_forward(x, layer.w1, layer.w2)
    return add_and_norm(x, ff)`,
    children: [],
  },
  {
    id: 'model.transformer_block.add_and_norm',
    name: 'add_and_norm',
    type: 'function',
    level: 2,
    parent: 'model.transformer_block',
    package_color: 'model',
    description:
      'The residual connection plus layer normalization that wraps each sublayer and keeps gradients stable through a deep stack.',
    source_file: 'model/transformer_block.py',
    source_line_start: 23,
    source_line_end: 30,
    signature: 'add_and_norm(x: Tensor, sublayer_out: Tensor) -> Tensor',
    source_code: `def add_and_norm(x: Tensor, sublayer_out: Tensor):
    """Residual connection followed by layer norm."""
    return layer_norm(x + sublayer_out)`,
    children: [],
  },

  // ── Level 2: functions under `model.feed_forward` ────────────────────────
  {
    id: 'model.feed_forward.feed_forward',
    name: 'feed_forward',
    type: 'function',
    level: 2,
    parent: 'model.feed_forward',
    package_color: 'model',
    description: 'Two linear layers with a GELU non-linearity between them, applied independently at each position.',
    source_file: 'model/feed_forward.py',
    source_line_start: 5,
    source_line_end: 12,
    signature: 'feed_forward(x: Tensor, w1: Tensor, w2: Tensor) -> Tensor',
    source_code: `def feed_forward(x: Tensor, w1: Tensor, w2: Tensor):
    """Position-wise feed-forward network."""
    return gelu(x @ w1) @ w2`,
    children: [],
  },

  // ── Level 2: functions under `model.output` ──────────────────────────────
  {
    id: 'model.output.project_to_vocab',
    name: 'project_to_vocab',
    type: 'function',
    level: 2,
    parent: 'model.output',
    package_color: 'model',
    description: 'Projects the final hidden state at each position onto the vocabulary to produce raw next-token logits.',
    source_file: 'model/output.py',
    source_line_start: 5,
    source_line_end: 10,
    signature: 'project_to_vocab(h: Tensor, w_vocab: Tensor) -> Tensor',
    source_code: `def project_to_vocab(h: Tensor, w_vocab: Tensor):
    """Hidden states -> vocabulary logits."""
    return h @ w_vocab`,
    children: [],
  },
  {
    id: 'model.output.softmax',
    name: 'softmax',
    type: 'function',
    level: 2,
    parent: 'model.output',
    package_color: 'model',
    description: 'Normalizes logits into a probability distribution over the next token.',
    source_file: 'model/output.py',
    source_line_start: 13,
    source_line_end: 18,
    signature: 'softmax(logits: Tensor) -> Tensor',
    source_code: `def softmax(logits: Tensor):
    """Numerically-stable softmax over the vocab dimension."""
    shifted = logits - logits.max(dim=-1, keepdim=True).values
    exp = shifted.exp()
    return exp / exp.sum(dim=-1, keepdim=True)`,
    children: [],
  },

  // ── Level 2: functions under `tokenizer.bpe` ─────────────────────────────
  {
    id: 'tokenizer.bpe.encode',
    name: 'encode',
    type: 'function',
    level: 2,
    parent: 'tokenizer.bpe',
    package_color: 'tokenizer',
    description: 'Splits text into bytes and repeatedly applies the learned merge rules to produce a compact subword token sequence.',
    source_file: 'tokenizer/bpe.py',
    source_line_start: 18,
    source_line_end: 30,
    signature: 'encode(self, text: str) -> list[int]',
    source_code: `def encode(self, text: str) -> list[int]:
    """Text -> subword token ids."""
    tokens = list(text.encode("utf-8"))
    while True:
        pair = self._best_pair(tokens)
        if pair is None:
            break
        tokens = self._merge_pairs(tokens, pair)
    return [self.vocab.token_to_id(t) for t in tokens]`,
    children: [],
  },
  {
    id: 'tokenizer.bpe.decode',
    name: 'decode',
    type: 'function',
    level: 2,
    parent: 'tokenizer.bpe',
    package_color: 'tokenizer',
    description: 'Reverses encoding: maps ids back to subword byte strings and joins them into the original text.',
    source_file: 'tokenizer/bpe.py',
    source_line_start: 33,
    source_line_end: 40,
    signature: 'decode(self, ids: list[int]) -> str',
    source_code: `def decode(self, ids: list[int]) -> str:
    """Token ids -> text."""
    tokens = [self.vocab.id_to_token(i) for i in ids]
    return b"".join(tokens).decode("utf-8", errors="replace")`,
    children: [],
  },
  {
    id: 'tokenizer.bpe._merge_pairs',
    name: '_merge_pairs',
    type: 'function',
    level: 2,
    parent: 'tokenizer.bpe',
    package_color: 'tokenizer',
    description: 'Collapses every occurrence of a chosen adjacent symbol pair into a single merged symbol.',
    source_file: 'tokenizer/bpe.py',
    source_line_start: 43,
    source_line_end: 56,
    signature: '_merge_pairs(self, tokens: list[bytes], pair: tuple[bytes, bytes]) -> list[bytes]',
    source_code: `def _merge_pairs(self, tokens, pair):
    """Merge all occurrences of \`pair\` into one symbol."""
    merged, i = [], 0
    while i < len(tokens):
        if i < len(tokens) - 1 and (tokens[i], tokens[i + 1]) == pair:
            merged.append(tokens[i] + tokens[i + 1])
            i += 2
        else:
            merged.append(tokens[i])
            i += 1
    return merged`,
    children: [],
  },

  // ── Level 2: functions under `tokenizer.vocab` ───────────────────────────
  {
    id: 'tokenizer.vocab.load_vocab',
    name: 'load_vocab',
    type: 'function',
    level: 2,
    parent: 'tokenizer.vocab',
    package_color: 'tokenizer',
    description: 'Reads the vocabulary file from disk and builds the token-to-id and id-to-token lookup tables.',
    source_file: 'tokenizer/vocab.py',
    source_line_start: 5,
    source_line_end: 14,
    signature: 'load_vocab(path: str) -> Vocab',
    source_code: `def load_vocab(path: str) -> "Vocab":
    """Build the bidirectional token<->id maps from a vocab file."""
    token_to_id = {}
    with open(path) as f:
        for i, line in enumerate(f):
            token_to_id[line.rstrip("\\n")] = i
    id_to_token = {i: t for t, i in token_to_id.items()}
    return Vocab(token_to_id, id_to_token)`,
    children: [],
  },
  {
    id: 'tokenizer.vocab.token_to_id',
    name: 'token_to_id',
    type: 'function',
    level: 2,
    parent: 'tokenizer.vocab',
    package_color: 'tokenizer',
    description: 'Maps a subword token string to its integer id, falling back to the unknown-token id.',
    source_file: 'tokenizer/vocab.py',
    source_line_start: 17,
    source_line_end: 21,
    signature: 'token_to_id(self, token: str) -> int',
    source_code: `def token_to_id(self, token: str) -> int:
    return self._t2i.get(token, self.unk_id)`,
    children: [],
  },
  {
    id: 'tokenizer.vocab.id_to_token',
    name: 'id_to_token',
    type: 'function',
    level: 2,
    parent: 'tokenizer.vocab',
    package_color: 'tokenizer',
    description: 'Maps an integer id back to its subword token string.',
    source_file: 'tokenizer/vocab.py',
    source_line_start: 24,
    source_line_end: 28,
    signature: 'id_to_token(self, idx: int) -> str',
    source_code: `def id_to_token(self, idx: int) -> str:
    return self._i2t.get(idx, self.unk_token)`,
    children: [],
  },

  // ── Level 2: functions under `training.loop` ─────────────────────────────
  {
    id: 'training.loop.train_epoch',
    name: 'train_epoch',
    type: 'function',
    level: 2,
    parent: 'training.loop',
    package_color: 'training',
    description: 'Runs one full pass over the dataset, calling train_step on each batch and accumulating the average loss.',
    source_file: 'training/loop.py',
    source_line_start: 10,
    source_line_end: 20,
    signature: 'train_epoch(model: Model, data: DataLoader, opt: Adam) -> float',
    source_code: `def train_epoch(model, data, opt) -> float:
    """One pass over the dataset."""
    total = 0.0
    for batch in data:
        total += train_step(model, batch, opt)
    return total / len(data)`,
    children: [],
  },
  {
    id: 'training.loop.train_step',
    name: 'train_step',
    type: 'function',
    level: 2,
    parent: 'training.loop',
    package_color: 'training',
    description: 'A single optimization step: forward pass, loss, backprop, and an optimizer update on one batch.',
    source_file: 'training/loop.py',
    source_line_start: 23,
    source_line_end: 36,
    signature: 'train_step(model: Model, batch: Batch, opt: Adam) -> float',
    source_code: `def train_step(model, batch, opt) -> float:
    """Forward, backward, and update on one batch."""
    logits = model(batch.inputs)
    loss = cross_entropy_loss(logits, batch.targets)
    grads = loss.backward()
    adam_step(model.params, grads, opt.state)
    return float(loss)`,
    children: [],
  },
  {
    id: 'training.loop.evaluate',
    name: 'evaluate',
    type: 'function',
    level: 2,
    parent: 'training.loop',
    package_color: 'training',
    description: 'Runs the model over held-out data without updating weights and returns the mean validation loss.',
    source_file: 'training/loop.py',
    source_line_start: 39,
    source_line_end: 48,
    signature: 'evaluate(model: Model, data: DataLoader) -> float',
    source_code: `def evaluate(model, data) -> float:
    """Mean loss over held-out data, no grad."""
    with no_grad():
        losses = [cross_entropy_loss(model(b.inputs), b.targets) for b in data]
    return sum(losses) / len(losses)`,
    children: [],
  },

  // ── Level 2: functions under `training.loss` ─────────────────────────────
  {
    id: 'training.loss.cross_entropy_loss',
    name: 'cross_entropy_loss',
    type: 'function',
    level: 2,
    parent: 'training.loss',
    package_color: 'training',
    description: 'Negative log-likelihood of the correct next token under the model distribution, averaged over the batch.',
    source_file: 'training/loss.py',
    source_line_start: 4,
    source_line_end: 12,
    signature: 'cross_entropy_loss(logits: Tensor, targets: Tensor) -> Tensor',
    source_code: `def cross_entropy_loss(logits, targets):
    """Mean next-token cross-entropy."""
    log_probs = log_softmax(logits, dim=-1)
    picked = log_probs.gather(-1, targets.unsqueeze(-1))
    return -picked.mean()`,
    children: [],
  },

  // ── Level 2: functions under `training.optimizer` ────────────────────────
  {
    id: 'training.optimizer.adam_step',
    name: 'adam_step',
    type: 'function',
    level: 2,
    parent: 'training.optimizer',
    package_color: 'training',
    description: 'One Adam update: maintains exponential moving averages of the gradient and its square to scale each parameter step.',
    source_file: 'training/optimizer.py',
    source_line_start: 6,
    source_line_end: 20,
    signature: 'adam_step(params: Params, grads: Grads, state: AdamState) -> None',
    source_code: `def adam_step(params, grads, state):
    """In-place Adam parameter update."""
    state.t += 1
    for p, g in zip(params, grads):
        state.m[p] = state.b1 * state.m[p] + (1 - state.b1) * g
        state.v[p] = state.b2 * state.v[p] + (1 - state.b2) * g * g
        m_hat = state.m[p] / (1 - state.b1 ** state.t)
        v_hat = state.v[p] / (1 - state.b2 ** state.t)
        p -= state.lr * m_hat / (v_hat.sqrt() + state.eps)`,
    children: [],
  },
  {
    id: 'training.optimizer.lr_schedule',
    name: 'lr_schedule',
    type: 'function',
    level: 2,
    parent: 'training.optimizer',
    package_color: 'training',
    description: 'The warmup-then-inverse-sqrt-decay learning rate schedule from the original Transformer paper.',
    source_file: 'training/optimizer.py',
    source_line_start: 23,
    source_line_end: 30,
    signature: 'lr_schedule(step: int, d_model: int, warmup: int) -> float',
    source_code: `def lr_schedule(step, d_model, warmup):
    """Noam warmup + inverse-sqrt decay."""
    step = max(step, 1)
    return d_model ** -0.5 * min(step ** -0.5, step * warmup ** -1.5)`,
    children: [],
  },

  // ── Level 2: functions under `utils.config` ──────────────────────────────
  {
    id: 'utils.config.load_config',
    name: 'load_config',
    type: 'function',
    level: 2,
    parent: 'utils.config',
    package_color: 'utils',
    description: 'Parses a YAML run config and validates that the model dimensions are consistent (d_model divisible by n_heads).',
    source_file: 'utils/config.py',
    source_line_start: 8,
    source_line_end: 18,
    signature: 'load_config(path: str) -> Config',
    source_code: `def load_config(path: str) -> Config:
    """Load and validate run configuration."""
    raw = yaml.safe_load(open(path))
    cfg = Config(**raw)
    assert cfg.d_model % cfg.n_heads == 0, "d_model must divide n_heads"
    return cfg`,
    children: [],
  },

  // ── Level 2: functions under `utils.io` ──────────────────────────────────
  {
    id: 'utils.io.save_checkpoint',
    name: 'save_checkpoint',
    type: 'function',
    level: 2,
    parent: 'utils.io',
    package_color: 'utils',
    description: 'Writes model weights and optimizer state to a checkpoint file so a run can be resumed later.',
    source_file: 'utils/io.py',
    source_line_start: 6,
    source_line_end: 14,
    signature: 'save_checkpoint(model: Model, opt: Adam, path: str) -> None',
    source_code: `def save_checkpoint(model, opt, path):
    """Persist weights + optimizer state."""
    torch.save({"model": model.state_dict(),
                "opt": opt.state}, path)`,
    children: [],
  },
  {
    id: 'utils.io.load_checkpoint',
    name: 'load_checkpoint',
    type: 'function',
    level: 2,
    parent: 'utils.io',
    package_color: 'utils',
    description: 'Restores model weights and optimizer state from a checkpoint file into existing objects.',
    source_file: 'utils/io.py',
    source_line_start: 17,
    source_line_end: 24,
    signature: 'load_checkpoint(model: Model, opt: Adam, path: str) -> None',
    source_code: `def load_checkpoint(model, opt, path):
    """Restore weights + optimizer state in place."""
    ckpt = torch.load(path)
    model.load_state_dict(ckpt["model"])
    opt.state = ckpt["opt"]`,
    children: [],
  },
]

const edges: GraphEdge[] = [
  // ── Level 0: between packages ────────────────────────────────────────────
  e('tokenizer', 'model', 'imports', 0, 'feeds integer token-id sequences into the embedding layer as the model’s entry point'),
  e('model', 'training', 'imports', 0, 'exposes the forward pass and learnable parameters that the training loop optimizes'),
  e('training', 'model', 'calls', 0, 'writes updated weights back into the model after every gradient step'),
  e('utils', 'model', 'imports', 0, 'supplies the model dimension config: d_model, n_heads, and layer count', 'INFERRED'),
  e('utils', 'training', 'imports', 0, 'supplies hyperparameters and the checkpoint save/load helpers'),
  e('utils', 'tokenizer', 'imports', 0, 'supplies the vocabulary file path from run config', 'INFERRED'),

  // ── Level 1: within `model` ──────────────────────────────────────────────
  e('model.embeddings', 'model.transformer_block', 'calls', 1, 'feeds embedded, position-encoded vectors into the stack of transformer blocks'),
  e('model.transformer_block', 'model.attention', 'calls', 1, 'invokes multi-head self-attention as the block’s first sublayer'),
  e('model.transformer_block', 'model.feed_forward', 'calls', 1, 'applies the position-wise feed-forward network as the block’s second sublayer'),
  e('model.transformer_block', 'model.output', 'calls', 1, 'passes the final block’s hidden states on to be projected into vocabulary logits'),

  // ── Level 1: within `tokenizer` ──────────────────────────────────────────
  e('tokenizer.bpe', 'tokenizer.vocab', 'calls', 1, 'looks up each merged subword in the vocabulary to emit and decode integer ids'),

  // ── Level 1: within `training` ───────────────────────────────────────────
  e('training.loop', 'training.loss', 'calls', 1, 'computes the cross-entropy loss on the model’s logits each step'),
  e('training.loop', 'training.optimizer', 'calls', 1, 'hands gradients to the Adam optimizer to update parameters'),

  // ── Level 1: within `utils` ──────────────────────────────────────────────
  e('utils.config', 'utils.io', 'calls', 1, 'passes the resolved checkpoint path so IO knows where to read and write', 'INFERRED'),

  // ── Level 2: within `model.attention` (hero drill) ───────────────────────
  e('model.attention.multi_head_attention', 'model.attention.project_qkv', 'calls', 2, 'first projects the input into per-head queries, keys, and values'),
  e('model.attention.multi_head_attention', 'model.attention.scaled_dot_product_attention', 'calls', 2, 'runs scaled dot-product attention over the projected heads'),
  e('model.attention.multi_head_attention', 'model.attention.combine_heads', 'calls', 2, 'merges the per-head outputs and applies the final output projection'),
  e('model.attention.project_qkv', 'model.attention.scaled_dot_product_attention', 'calls', 2, 'supplies the Q, K, and V tensors that attention scores are computed from'),
  e('model.attention.scaled_dot_product_attention', 'model.attention.combine_heads', 'calls', 2, 'passes the per-head attended values to be concatenated back together'),

  // ── Level 2: within `model.embeddings` ───────────────────────────────────
  e('model.embeddings.token_embedding', 'model.embeddings.positional_encoding', 'calls', 2, 'the looked-up token vectors are summed with the positional signal', 'INFERRED'),

  // ── Level 2: within `model.transformer_block` ────────────────────────────
  e('model.transformer_block.transformer_block', 'model.transformer_block.add_and_norm', 'calls', 2, 'wraps each sublayer output in a residual connection and layer norm'),

  // ── Level 2: within `model.output` ───────────────────────────────────────
  e('model.output.project_to_vocab', 'model.output.softmax', 'calls', 2, 'turns the raw vocabulary logits into a normalized probability distribution'),

  // ── Level 2: within `tokenizer.bpe` ──────────────────────────────────────
  e('tokenizer.bpe.encode', 'tokenizer.bpe._merge_pairs', 'calls', 2, 'repeatedly merges the most frequent adjacent pair while encoding'),

  // ── Level 2: within `tokenizer.vocab` ────────────────────────────────────
  e('tokenizer.vocab.load_vocab', 'tokenizer.vocab.token_to_id', 'calls', 2, 'populates the forward map that token_to_id reads from', 'INFERRED'),

  // ── Level 2: within `training.loop` ──────────────────────────────────────
  e('training.loop.train_epoch', 'training.loop.train_step', 'calls', 2, 'invokes a forward/backward step for every batch in the epoch'),
  e('training.loop.train_step', 'training.loop.evaluate', 'calls', 2, 'periodically runs evaluation between training steps', 'INFERRED'),

  // ── Level 2: within `training.optimizer` ─────────────────────────────────
  e('training.optimizer.lr_schedule', 'training.optimizer.adam_step', 'calls', 2, 'provides the current learning rate that scales each Adam update'),

  // ── Level 2: within `utils.io` ───────────────────────────────────────────
  e('utils.io.save_checkpoint', 'utils.io.load_checkpoint', 'calls', 2, 'writes the checkpoint format that load_checkpoint later reads back', 'INFERRED'),

  // ── Cross-boundary calls (different parents) ─────────────────────────────
  // These never render as plain edges at a level (only sibling edges do);
  // they feed the aggregated "call sites" boxes and the hover "Called from"
  // lists, showing who calls into a file/function from elsewhere.
  e('training.loop', 'model.transformer_block', 'calls', 1, 'drives the forward pass through the stacked blocks every training step'),
  e('training.loop', 'tokenizer.bpe', 'calls', 1, 'tokenizes each raw text batch before it enters the model', 'INFERRED'),
  e('utils.config', 'training.loop', 'calls', 1, 'hands the parsed run configuration to the training entry point'),
  e('training.loop.train_step', 'model.embeddings.token_embedding', 'calls', 2, 'starts the forward pass by embedding the input token batch'),
  e('model.transformer_block.transformer_block', 'model.attention.multi_head_attention', 'calls', 2, 'runs multi-head attention as the first sublayer of every block'),
  e('model.transformer_block.transformer_block', 'model.feed_forward.feed_forward', 'calls', 2, 'applies the position-wise feed-forward network after attention'),
  e('model.transformer_block.transformer_block', 'model.output.project_to_vocab', 'calls', 2, 'sends the last block’s hidden states into the vocabulary projection'),
  e('training.loop.train_step', 'training.loss.cross_entropy_loss', 'calls', 2, 'scores the model’s logits against the target ids each step'),
  e('training.loop.train_step', 'training.optimizer.adam_step', 'calls', 2, 'applies the Adam update after gradients are computed'),
  e('training.loop.train_epoch', 'utils.io.save_checkpoint', 'calls', 2, 'persists model and optimizer state at the end of every epoch'),
  e('training.loop.train_epoch', 'utils.config.load_config', 'calls', 2, 'loads the run configuration before the first epoch starts'),
  e('training.loop.train_epoch', 'tokenizer.bpe.encode', 'calls', 2, 'encodes each raw text sample into token ids when building batches', 'INFERRED'),
  e('tokenizer.bpe.encode', 'tokenizer.vocab.token_to_id', 'calls', 2, 'maps each merged subword string to its integer id'),
  e('tokenizer.bpe.decode', 'tokenizer.vocab.id_to_token', 'calls', 2, 'looks up the subword string for every id being decoded'),
]

function e(
  source: string,
  target: string,
  relation: GraphEdge['relation'],
  level: GraphEdge['level'],
  label: string,
  confidence: GraphEdge['confidence'] = 'EXTRACTED',
): GraphEdge {
  return {
    id: `edge_${source}__${target}`,
    source,
    target,
    relation,
    level,
    label,
    confidence,
  }
}

export const sampleGraph: CodeGraph = {
  repo: 'nanoformer',
  generated_at: '2026-06-15T10:00:00Z',
  nodes,
  edges,
}
