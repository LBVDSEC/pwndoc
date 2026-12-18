<!-- CUSTOM ADDITION: Werkinstructies (work instruction checklists) -->
<template>
<div class="wi-page q-pa-md">
	<div class="row items-center q-mb-md q-gutter-sm">
		<div class="text-h6 col-auto">{{$t('workInstructions')}}</div>
		<q-space />
		<template v-if="isEditable && workInstructions.length > 0">
			<q-btn data-testid="wi-check-all-audit" flat no-caps icon="done_all" :label="$t('checkAll')" @click="setAllAudit(true)" />
			<q-btn data-testid="wi-uncheck-all-audit" flat no-caps icon="remove_done" :label="$t('uncheckAll')" @click="setAllAudit(false)" />
		</template>
	</div>

	<q-card v-if="isEditable" flat bordered class="q-mb-md" data-testid="wi-add">
		<q-card-section class="row items-center q-gutter-sm">
			<q-select
				class="col"
				dense outlined emit-value map-options
				v-model="selectedToAdd"
				:options="availableOptions"
				:label="$t('workInstructionsAdd')"
				:disable="availableOptions.length === 0"
			/>
			<q-btn color="secondary" unelevated no-caps icon="add" :label="$t('workInstructionsAddButton')" :disable="!selectedToAdd" @click="addSelected" />
		</q-card-section>
	</q-card>

	<div v-if="!loading && workInstructions.length === 0" class="text-grey-7 q-pa-md">{{$t('noWorkInstructions')}}</div>

	<q-card v-for="wi of workInstructions" :key="wi._id" flat bordered class="q-mb-md">
		<q-card-section class="row items-center q-gutter-sm">
			<div class="col">
				<div class="text-subtitle1 text-weight-bold">{{wi.title}}</div>
				<div class="text-caption text-grey-7">{{wi.sourceFilename}}</div>
			</div>
			<q-badge v-if="wi.outdated" color="warning" text-color="black">
				{{$t('newerVersionAvailable')}}
				<q-tooltip>{{$t('newerVersionHint')}}</q-tooltip>
			</q-badge>
			<q-badge :color="progressOf(wi).checked === progressOf(wi).total ? 'positive' : 'grey-7'">
				{{progressOf(wi).checked}} / {{progressOf(wi).total}}
			</q-badge>
			<template v-if="isEditable">
				<q-btn flat dense no-caps icon="done_all" :label="$t('checkAll')" @click="setInstruction(wi, true)" />
				<q-btn flat dense no-caps icon="remove_done" :label="$t('uncheckAll')" @click="setInstruction(wi, false)" />
			</template>
			<q-btn :data-testid="`wi-pdf-${wi._id}`" color="primary" unelevated dense no-caps icon="picture_as_pdf" :label="$t('generatePdf')" @click="downloadPdf(wi)" />
			<q-btn v-if="isEditable" flat dense round color="negative" icon="delete" @click="removeInstruction(wi)" />
		</q-card-section>
		<q-separator />
		<q-card-section>
			<template v-for="(node, index) of wi.nodes" :key="node._id || index">
				<div v-if="isHeading(node)" :class="['row items-center wi-heading', `wi-${node.type}`]">
					<div class="col">{{node.text}}</div>
					<template v-if="isEditable && hasItemsUnder(wi, index)">
						<q-btn flat dense round size="sm" icon="done_all" @click="setSection(wi, index, true)">
							<q-tooltip>{{$t('checkSection')}}</q-tooltip>
						</q-btn>
						<q-btn flat dense round size="sm" icon="remove_done" @click="setSection(wi, index, false)">
							<q-tooltip>{{$t('uncheckSection')}}</q-tooltip>
						</q-btn>
					</template>
				</div>
				<div v-else-if="node.type === 'item'" class="wi-item" :style="{paddingLeft: `${(node.depth || 0) * 24}px`}">
					<q-checkbox
						dense
						:model-value="!!node.checked"
						:label="node.text"
						:disable="!isEditable"
						@update:model-value="value => toggleItem(wi, node, value)"
					>
						<q-tooltip v-if="node.checked && node.checkedBy">{{checkedInfo(node)}}</q-tooltip>
					</q-checkbox>
				</div>
				<div v-else class="wi-text text-grey-7" :style="{paddingLeft: `${(node.depth || 0) * 24 + 28}px`}">{{node.text}}</div>
			</template>
		</q-card-section>
	</q-card>
</div>
</template>

<script>
import { Notify, Dialog } from 'quasar'
import WorkInstructionService from '@/services/work-instruction'
import Utils from '@/services/utils'
import { $t } from '@/boot/i18n'
import { itemIdsUnder, countChecked } from './helpers'

export default {
	inject: ['frontEndAuditState'],

	data() {
		return {
			auditId: null,
			workInstructions: [],
			available: [],
			selectedToAdd: null,
			loading: true,
			AUDIT_VIEW_STATE: Utils.AUDIT_VIEW_STATE
		}
	},

	computed: {
		isEditable() {
			return this.frontEndAuditState === this.AUDIT_VIEW_STATE.EDIT
		},
		availableOptions() {
			return this.available.map(w => ({label: w.title && w.title !== w.name ? `${w.name} — ${w.title}` : w.name, value: w._id}))
		}
	},

	watch: {
		// After a reload the audit state arrives after mount
		isEditable(editable) {
			if (editable) this.fetchAvailable()
		}
	},

	mounted() {
		this.auditId = this.$route.params.auditId
		// The event carries no data (socket rooms are not authenticated): re-fetch via the API
		this.onSocketUpdate = () => this.fetch()
		this.$socket.on('work-instructions:updated', this.onSocketUpdate)
		this.$socket.emit('menu', {menu: 'workInstructions', room: this.auditId})
		this.fetch()
	},

	beforeUnmount() {
		this.$socket.off('work-instructions:updated', this.onSocketUpdate)
	},

	methods: {
		notifyError(err, fallback) {
			const message = (err && err.response && err.response.data && err.response.data.datas) || fallback || 'Error'
			Notify.create({message, color: 'negative', textColor: 'white', position: 'top-right'})
		},

		fetch() {
			this.loading = true
			return Promise.all([
				WorkInstructionService.getAuditWorkInstructions(this.auditId)
				.then(res => { this.workInstructions = res.data.datas || [] }),
				this.fetchAvailable()
			])
			.catch(err => this.notifyError(err))
			.finally(() => { this.loading = false })
		},

		fetchAvailable() {
			if (!this.isEditable) return Promise.resolve()
			return WorkInstructionService.getAvailable(this.auditId)
			.then(res => { this.available = res.data.datas || [] })
			.catch(err => this.notifyError(err))
		},

		isHeading(node) {
			return ['h1', 'h2', 'h3'].includes(node.type)
		},

		progressOf(wi) {
			return countChecked([wi])
		},

		hasItemsUnder(wi, index) {
			return itemIdsUnder(wi.nodes, index).length > 0
		},

		checkedInfo(node) {
			const who = node.checkedBy ? `${node.checkedBy.firstname || ''} ${node.checkedBy.lastname || ''}`.trim() : ''
			const when = node.checkedAt ? new Date(node.checkedAt).toLocaleString('nl-NL') : ''
			return [who, when].filter(Boolean).join(' · ')
		},

		addSelected() {
			if (!this.selectedToAdd) return
			return WorkInstructionService.addToAudit(this.auditId, this.selectedToAdd)
			.then(() => {
				this.selectedToAdd = null
				return this.fetch()
			})
			.catch(err => this.notifyError(err))
		},

		// Optimistic update of the given items; rolled back when saving fails
		applyChecks(wi, nodeIds, checked) {
			if (nodeIds.length === 0) return Promise.resolve()
			const nodes = wi.nodes.filter(n => nodeIds.includes(n._id))
			const previous = nodes.map(n => n.checked)
			nodes.forEach(n => { n.checked = checked })
			return WorkInstructionService.setItems(this.auditId, wi._id, nodeIds, checked)
			.catch(err => {
				nodes.forEach((n, i) => { n.checked = previous[i] })
				this.notifyError(err)
			})
		},

		toggleItem(wi, node, value) {
			return this.applyChecks(wi, [node._id], !!value)
		},

		setSection(wi, headingIndex, checked) {
			return this.applyChecks(wi, itemIdsUnder(wi.nodes, headingIndex), checked)
		},

		setInstruction(wi, checked) {
			return this.applyChecks(wi, wi.nodes.filter(n => n.type === 'item').map(n => n._id), checked)
		},

		setAllAudit(checked) {
			const run = () => WorkInstructionService.setAll(this.auditId, checked)
				.then(() => WorkInstructionService.getAuditWorkInstructions(this.auditId))
				.then(res => { this.workInstructions = res.data.datas || [] })
				.catch(err => this.notifyError(err))
			if (checked) return run()
			Dialog.create({
				title: $t('msg.confirmSuppression'),
				message: $t('confirmUncheckAll'),
				ok: {label: $t('btn.confirm'), color: 'negative'},
				cancel: {label: $t('btn.cancel'), color: 'white'}
			})
			.onOk(run)
		},

		removeInstruction(wi) {
			Dialog.create({
				title: $t('msg.confirmSuppression'),
				message: $t('confirmRemoveWorkInstruction'),
				ok: {label: $t('btn.confirm'), color: 'negative'},
				cancel: {label: $t('btn.cancel'), color: 'white'}
			})
			.onOk(() => WorkInstructionService.removeFromAudit(this.auditId, wi._id)
				.then(() => this.fetch())
				.catch(err => this.notifyError(err)))
		},

		downloadPdf(wi) {
			return WorkInstructionService.downloadPdf(this.auditId, wi._id)
			.then(response => {
				const blob = new Blob([response.data], {type: 'application/pdf'})
				const link = document.createElement('a')
				link.href = window.URL.createObjectURL(blob)
				const disposition = response.headers['content-disposition'] || ''
				link.download = disposition.split('"')[1] || 'work-instruction.pdf'
				document.body.appendChild(link)
				link.click()
				link.remove()
			})
			.catch(err => this.notifyError(err, 'Error generating PDF'))
		}
	}
}
</script>

<style scoped>
.wi-heading { margin-top: 12px; font-weight: 600; }
.wi-h1 { font-size: 1.15rem; }
.wi-h2 { font-size: 1.05rem; }
.wi-h3 { font-size: 0.95rem; }
.wi-item { padding-top: 2px; padding-bottom: 2px; }
.wi-text { font-size: 0.85rem; padding-top: 2px; padding-bottom: 2px; }
</style>
