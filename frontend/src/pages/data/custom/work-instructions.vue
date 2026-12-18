<!-- CUSTOM ADDITION: manage the work instruction library -->
<template>
<q-card>
	<q-card-section class="row items-center q-gutter-sm">
		<div class="col text-grey-8">{{$t('workInstructions')}}</div>
		<q-file
			v-if="canCreate"
			data-testid="wi-upload"
			dense outlined multiple
			accept=".md,text/markdown"
			:label="$t('uploadWorkInstructions')"
			:model-value="null"
			style="min-width: 260px"
			@update:model-value="files => uploadFiles(files)"
		>
			<template v-slot:prepend><q-icon name="upload_file" /></template>
		</q-file>
	</q-card-section>
	<q-card-section>
		<q-markup-table flat dense separator="horizontal">
			<thead>
				<tr>
					<th class="text-left">{{$t('name')}}</th>
					<th class="text-left">{{$t('title')}}</th>
					<th class="text-right">{{$t('itemCount')}}</th>
					<th class="text-left">{{$t('lastModified')}}</th>
					<th></th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="wi of library" :key="wi._id">
					<td>{{wi.name}}<div class="text-caption text-grey-7">{{wi.sourceFilename}}</div></td>
					<td>{{wi.title}}</td>
					<td class="text-right">{{wi.itemCount}}</td>
					<td>{{formatDate(wi.updatedAt)}}</td>
					<td class="text-right">
						<q-btn flat dense round icon="visibility" @click="showPreview(wi)">
							<q-tooltip>{{$t('previewWorkInstruction')}}</q-tooltip>
						</q-btn>
						<q-btn v-if="canUpdate" :data-testid="`wi-replace-${wi._id}`" flat dense round icon="published_with_changes" @click="pickReplacement(wi)">
							<q-tooltip>{{$t('replaceWorkInstruction')}}</q-tooltip>
						</q-btn>
						<q-btn v-if="canDelete" :data-testid="`wi-delete-${wi._id}`" flat dense round color="negative" icon="delete" @click="confirmDelete(wi)" />
					</td>
				</tr>
				<tr v-if="library.length === 0">
					<td colspan="5" class="text-grey-7">{{$t('noWorkInstructions')}}</td>
				</tr>
			</tbody>
		</q-markup-table>
		<input ref="replaceInput" type="file" accept=".md,text/markdown" style="display: none" @change="onReplacePicked">
	</q-card-section>

	<q-dialog v-model="preview.open">
		<q-card style="min-width: 600px; max-width: 90vw">
			<q-card-section class="text-h6">{{preview.name}}</q-card-section>
			<q-card-section style="max-height: 70vh" class="scroll">
				<div v-for="(node, index) of preview.nodes" :key="index"
					:class="{'text-weight-bold q-mt-sm': ['h1','h2','h3'].includes(node.type), 'text-grey-7': node.type === 'text'}"
					:style="{paddingLeft: `${(node.depth || 0) * 20}px`}">
					<q-icon v-if="node.type === 'item'" name="check_box_outline_blank" size="xs" class="q-mr-xs" />{{node.text}}
				</div>
			</q-card-section>
		</q-card>
	</q-dialog>
</q-card>
</template>

<script>
import { Notify, Dialog } from 'quasar'
import WorkInstructionService from '@/services/work-instruction'
import { useUserStore } from 'src/stores/user'
import { $t } from '@/boot/i18n'

export function readFileAsText(file) {
	if (file && typeof file.text === 'function') return file.text()
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(reader.result)
		reader.onerror = () => reject(reader.error)
		reader.readAsText(file)
	})
}

export default {
	data() {
		return {
			userStore: useUserStore(),
			library: [],
			replaceTarget: null,
			preview: {open: false, name: '', nodes: []}
		}
	},

	computed: {
		canCreate() { return this.userStore.isAllowed('work-instructions:create') },
		canUpdate() { return this.userStore.isAllowed('work-instructions:update') },
		canDelete() { return this.userStore.isAllowed('work-instructions:delete') }
	},

	mounted() {
		this.getLibrary()
	},

	methods: {
		notify(message, color = 'positive') {
			Notify.create({message, color, textColor: 'white', position: 'top-right'})
		},

		errorMessage(err) {
			return (err && err.response && err.response.data && err.response.data.datas) || 'Error'
		},

		formatDate(value) {
			return value ? new Date(value).toLocaleString('nl-NL') : ''
		},

		getLibrary() {
			return WorkInstructionService.getLibrary()
			.then(res => { this.library = res.data.datas || [] })
			.catch(err => this.notify(this.errorMessage(err), 'negative'))
		},

		async uploadFiles(files) {
			const list = Array.isArray(files) ? files : (files ? [files] : [])
			for (const file of list) {
				try {
					const markdown = await readFileAsText(file)
					await WorkInstructionService.createLibraryItem({sourceFilename: file.name, markdown})
					this.notify(`${file.name}: ok`)
				}
				catch (err) {
					this.notify(`${file.name}: ${this.errorMessage(err)}`, 'negative')
				}
			}
			await this.getLibrary()
		},

		pickReplacement(wi) {
			this.replaceTarget = wi
			this.$refs.replaceInput.value = ''
			this.$refs.replaceInput.click()
		},

		onReplacePicked(event) {
			const file = event.target.files && event.target.files[0]
			if (file && this.replaceTarget) this.replaceFile(this.replaceTarget, file)
		},

		async replaceFile(wi, file) {
			try {
				const markdown = await readFileAsText(file)
				await WorkInstructionService.updateLibraryItem(wi._id, {sourceFilename: file.name, markdown})
				this.notify(`${wi.name}: ok`)
			}
			catch (err) {
				this.notify(`${wi.name}: ${this.errorMessage(err)}`, 'negative')
			}
			await this.getLibrary()
		},

		confirmDelete(wi) {
			Dialog.create({
				title: $t('msg.confirmSuppression'),
				message: $t('confirmDeleteWorkInstruction'),
				ok: {label: $t('btn.confirm'), color: 'negative'},
				cancel: {label: $t('btn.cancel'), color: 'white'}
			})
			.onOk(() => WorkInstructionService.deleteLibraryItem(wi._id)
				.then(() => this.getLibrary())
				.catch(err => this.notify(this.errorMessage(err), 'negative')))
		},

		showPreview(wi) {
			return WorkInstructionService.getLibraryItem(wi._id)
			.then(res => {
				this.preview = {open: true, name: res.data.datas.name, nodes: res.data.datas.preview || []}
			})
			.catch(err => this.notify(this.errorMessage(err), 'negative'))
		}
	}
}
</script>
