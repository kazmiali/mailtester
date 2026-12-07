<script setup lang="ts">
import { openCookieSettings } from './cookie-consent-store'
</script>

<template>
  <div class="cookie-settings">
    <button type="button" class="cookie-settings-link" @click="openCookieSettings">
      Cookie settings
    </button>
  </div>
</template>

<style scoped>
.cookie-settings {
  margin-top: 24px;
  text-align: right;
}

.cookie-settings-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--vp-c-text-2);
  font-size: 0.8rem;
  text-decoration: underline;
  cursor: pointer;
}

.cookie-settings-link:hover {
  color: var(--vp-c-text-1);
}
</style>
