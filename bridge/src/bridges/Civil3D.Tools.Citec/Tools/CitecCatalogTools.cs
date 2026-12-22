using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.Civil.ApplicationServices;
using Autodesk.Civil.DatabaseServices;
using Autodesk.Civil.DatabaseServices.Styles;
using Autodesk.Mcp.Sdk.Tools;
using Autodesk.Mcp.Shared.Dtos;
using Autodesk.Mcp.Shared.Enums;
using Civil3D.Tools.Abstractions;
using Civil3D.Tools.Citec.Dtos;

namespace Civil3D.Tools.Citec.Tools;

/// <summary>
/// Lists all localized point file formats registered in the active Civil 3D drawing
/// (works seamlessly across Spanish and English installations).
/// </summary>
[McpTool(
    "list_point_file_formats",
    "List Point File Formats",
    "Lists localized point file format names (e.g. PENZD/PNEZD) available in the active Civil 3D drawing.",
    Category = ToolCategory.Cogo,
    Permission = ToolPermission.ReadOnly,
    Risk = ToolRisk.Low,
    Version = "1.0.0",
    Tags = new[] { "cogo", "points", "format", "read-only" })]
public sealed class ListPointFileFormatsTool : Civil3DToolBase<EmptyParameters, PointFileFormatsDto>
{
    /// <summary>Creates the tool.</summary>
    public ListPointFileFormatsTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<PointFileFormatsDto> ExecuteToolCoreAsync(EmptyParameters input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");

        var dto = new PointFileFormatsDto();
        PointFileFormatCollection formats = PointFileFormatCollection.GetPointFileFormats(doc.Database);
        foreach (PointFileFormat fmt in formats)
        {
            if (!string.IsNullOrWhiteSpace(fmt.Name))
            {
                dto.Items.Add(fmt.Name);
            }
        }
        return Task.FromResult(dto);
    }
}

/// <summary>
/// Returns dynamic catalog metadata (units, styles, label sets, assemblies and layers) from the active drawing
/// so UI and Gemini never hardcode localized Spanish or English names.
/// </summary>
[McpTool(
    "list_drawing_catalog",
    "List Drawing Catalog",
    "Returns available styles, label sets, assemblies, layers and units from the active Civil 3D drawing (ES/EN safe).",
    Category = ToolCategory.Drawing,
    Permission = ToolPermission.ReadOnly,
    Risk = ToolRisk.Low,
    Version = "1.0.0",
    Tags = new[] { "catalog", "styles", "layers", "read-only" })]
public sealed class ListDrawingCatalogTool : Civil3DToolBase<EmptyParameters, DrawingCatalogDto>
{
    /// <summary>Creates the tool.</summary>
    public ListDrawingCatalogTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<DrawingCatalogDto> ExecuteToolCoreAsync(EmptyParameters input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        var dto = new DrawingCatalogDto
        {
            Units = doc.Database.Insunits.ToString(),
        };

        using Transaction tr = doc.Database.TransactionManager.StartTransaction();
        foreach (ObjectId id in civilDoc.Styles.SurfaceStyles)
        {
            if (tr.GetObject(id, OpenMode.ForRead) is SurfaceStyle s) dto.SurfaceStyles.Add(s.Name);
        }
        foreach (ObjectId id in civilDoc.Styles.AlignmentStyles)
        {
            if (tr.GetObject(id, OpenMode.ForRead) is AlignmentStyle s) dto.AlignmentStyles.Add(s.Name);
        }
        foreach (ObjectId id in civilDoc.Styles.ProfileStyles)
        {
            if (tr.GetObject(id, OpenMode.ForRead) is ProfileStyle s) dto.ProfileStyles.Add(s.Name);
        }
        foreach (ObjectId id in civilDoc.Styles.LabelSetStyles.AlignmentLabelSetStyles)
        {
            if (tr.GetObject(id, OpenMode.ForRead) is AlignmentLabelSetStyle ls) dto.LabelSets.Add(ls.Name);
        }
        foreach (ObjectId id in civilDoc.AssemblyCollection)
        {
            if (tr.GetObject(id, OpenMode.ForRead) is Autodesk.Civil.DatabaseServices.Assembly a) dto.Assemblies.Add(a.Name);
        }
        if (tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead) is LayerTable lt)
        {
            foreach (ObjectId id in lt)
            {
                if (tr.GetObject(id, OpenMode.ForRead) is LayerTableRecord ltr) dto.Layers.Add(ltr.Name);
            }
        }
        tr.Commit();

        return Task.FromResult(dto);
    }
}
