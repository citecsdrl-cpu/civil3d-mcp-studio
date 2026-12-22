namespace Civil3D.Tools.Citec.Dtos;

/// <summary>Result of listing point file formats available in the active drawing (ES/EN).</summary>
public sealed class PointFileFormatsDto
{
    /// <summary>Localized point file format names present in the drawing database.</summary>
    public List<string> Items { get; set; } = new();
}

/// <summary>Dynamic catalog of drawing styles, objects, layers and units (ES/EN safe).</summary>
public sealed class DrawingCatalogDto
{
    /// <summary>Drawing insertion units label.</summary>
    public string Units { get; set; } = "m";

    /// <summary>Available surface style names.</summary>
    public List<string> SurfaceStyles { get; set; } = new();

    /// <summary>Available alignment style names.</summary>
    public List<string> AlignmentStyles { get; set; } = new();

    /// <summary>Available profile style names.</summary>
    public List<string> ProfileStyles { get; set; } = new();

    /// <summary>Available alignment label set names.</summary>
    public List<string> LabelSets { get; set; } = new();

    /// <summary>Available assembly names.</summary>
    public List<string> Assemblies { get; set; } = new();

    /// <summary>Layer names present in the drawing.</summary>
    public List<string> Layers { get; set; } = new();
}

/// <summary>Input for <c>create_surface_from_points</c>.</summary>
public sealed class CreateSurfaceFromPointsInput
{
    /// <summary>Name of the new TIN surface.</summary>
    public string SurfaceName { get; set; } = "TN_Superficie";

    /// <summary>Optional description for the surface.</summary>
    public string? Description { get; set; }

    /// <summary>Optional absolute local path to the point file (.txt/.csv/.xyz).</summary>
    public string? FilePath { get; set; }

    /// <summary>Optional uploaded file content (written to a temp file by the bridge).</summary>
    public string? FileContent { get; set; }

    /// <summary>Original uploaded filename for extension detection.</summary>
    public string? FileName { get; set; }

    /// <summary>Localized point file format name (if omitted, auto-detects PENZD/PNEZD comma/space).</summary>
    public string? FormatName { get; set; }

    /// <summary>Optional surface style name from the drawing catalog.</summary>
    public string? StyleName { get; set; }

    /// <summary>Whether to also create a COGO PointGroup from the imported file.</summary>
    public bool CreatePointGroup { get; set; }

    /// <summary>Explicit confirmation flag required for write operations.</summary>
    public bool Confirm { get; set; }
}

/// <summary>Input for <c>create_alignment_from_polyline</c>.</summary>
public sealed class CreateAlignmentFromPolylineInput
{
    /// <summary>Name of the alignment to create.</summary>
    public string AlignmentName { get; set; } = "Eje_Principal";

    /// <summary>Optional AutoCAD entity handle of the source polyline (uses active selection if omitted).</summary>
    public string? PolylineHandle { get; set; }

    /// <summary>Starting station value in drawing units.</summary>
    public double StartStation { get; set; }

    /// <summary>Whether to insert circular curves between tangents.</summary>
    public bool AddCurvesBetweenTangents { get; set; } = true;

    /// <summary>Default curve radius in drawing units.</summary>
    public double DefaultRadius { get; set; } = 50.0;

    /// <summary>Whether to erase the source polyline after alignment creation.</summary>
    public bool EraseExistingEntities { get; set; }

    /// <summary>Optional layer name for the alignment.</summary>
    public string? LayerName { get; set; }

    /// <summary>Optional alignment style name from drawing catalog.</summary>
    public string? StyleName { get; set; }

    /// <summary>Optional alignment label set name from drawing catalog.</summary>
    public string? LabelSetName { get; set; }

    /// <summary>Explicit confirmation flag.</summary>
    public bool Confirm { get; set; }
}

/// <summary>Input for <c>sample_profile_stations</c>.</summary>
public sealed class SampleProfileStationsInput
{
    /// <summary>Alignment name.</summary>
    public string AlignmentName { get; set; } = "";

    /// <summary>Profile name to sample.</summary>
    public string ProfileName { get; set; } = "";

    /// <summary>Sampling interval in drawing units.</summary>
    public double Interval { get; set; } = 20.0;
}

/// <summary>Single station/elevation point.</summary>
public sealed class StationElevationPointDto
{
    /// <summary>Station along alignment.</summary>
    public double Station { get; set; }

    /// <summary>Elevation value.</summary>
    public double Elevation { get; set; }

    /// <summary>Optional vertical curve length (for FG PVIs).</summary>
    public double CurveLength { get; set; }
}

/// <summary>Input for <c>create_balanced_profile</c>.</summary>
public sealed class CreateBalancedProfileInput
{
    /// <summary>Alignment name.</summary>
    public string AlignmentName { get; set; } = "";

    /// <summary>Optional reference surface name (used to create EG profile if missing).</summary>
    public string? SurfaceName { get; set; }

    /// <summary>Optional EG profile name.</summary>
    public string? EgProfileName { get; set; }

    /// <summary>Name of the new balanced FG layout profile.</summary>
    public string FgProfileName { get; set; } = "Rasante_Balanceada";

    /// <summary>Computed PVI station/elevation list from the balance optimizer.</summary>
    public List<StationElevationPointDto> Pvis { get; set; } = new();

    /// <summary>Whether to also place a ProfileView.</summary>
    public bool CreateProfileView { get; set; }

    /// <summary>Optional profile style name.</summary>
    public string? StyleName { get; set; }

    /// <summary>Optional profile label set name.</summary>
    public string? LabelSetName { get; set; }

    /// <summary>Explicit confirmation flag.</summary>
    public bool Confirm { get; set; }
}

/// <summary>Pavement layer thickness inputs for typical section creation.</summary>
public sealed class PavementDepthsDto
{
    /// <summary>Top wearing course thickness.</summary>
    public double Pave1 { get; set; } = 0.05;

    /// <summary>Secondary asphalt layer thickness.</summary>
    public double Pave2 { get; set; } = 0.075;

    /// <summary>Base course thickness.</summary>
    public double Base { get; set; } = 0.20;

    /// <summary>Subbase thickness.</summary>
    public double SubBase { get; set; } = 0.25;
}

/// <summary>Input for <c>create_assembly</c>.</summary>
public sealed class CreateAssemblyInput
{
    /// <summary>Assembly name.</summary>
    public string AssemblyName { get; set; } = "Seccion_Tipica_CITEC";

    /// <summary>Lane width in drawing units.</summary>
    public double LaneWidth { get; set; } = 3.5;

    /// <summary>Lane cross slope percentage (e.g. -2.0).</summary>
    public double LaneSlopePct { get; set; } = -2.0;

    /// <summary>Shoulder width.</summary>
    public double ShoulderWidth { get; set; } = 1.0;

    /// <summary>Shoulder slope percentage.</summary>
    public double ShoulderSlopePct { get; set; } = -4.0;

    /// <summary>Whether to attach curb and sidewalk subassemblies.</summary>
    public bool HasCurbAndSidewalk { get; set; }

    /// <summary>Sidewalk width.</summary>
    public double SidewalkWidth { get; set; } = 1.5;

    /// <summary>Cut daylight slope ratio (H:1V).</summary>
    public double CutSlopeRatio { get; set; } = 1.0;

    /// <summary>Fill daylight slope ratio (H:1V).</summary>
    public double FillSlopeRatio { get; set; } = 1.5;

    /// <summary>Pavement structure layer depths.</summary>
    public PavementDepthsDto PavementDepths { get; set; } = new();

    /// <summary>Whether to mirror symmetrically on Left and Right sides.</summary>
    public bool Symmetric { get; set; } = true;

    /// <summary>Insertion X coordinate.</summary>
    public double InsertX { get; set; }

    /// <summary>Insertion Y coordinate.</summary>
    public double InsertY { get; set; }

    /// <summary>Explicit confirmation flag.</summary>
    public bool Confirm { get; set; }
}

/// <summary>Input for <c>create_corridor</c>.</summary>
public sealed class CreateCorridorInput
{
    /// <summary>Corridor name.</summary>
    public string CorridorName { get; set; } = "Corredor_Principal";

    /// <summary>Alignment name.</summary>
    public string AlignmentName { get; set; } = "";

    /// <summary>Design profile (FG) name.</summary>
    public string ProfileName { get; set; } = "";

    /// <summary>Assembly name.</summary>
    public string AssemblyName { get; set; } = "";

    /// <summary>Optional target existing ground surface name.</summary>
    public string? TargetSurfaceName { get; set; }

    /// <summary>Frequency along tangents.</summary>
    public double TangentFrequency { get; set; } = 20.0;

    /// <summary>Frequency along curves.</summary>
    public double CurveFrequency { get; set; } = 5.0;

    /// <summary>Whether to create a corridor Top surface.</summary>
    public bool CreateTopSurface { get; set; } = true;

    /// <summary>Whether to create a corridor Datum surface.</summary>
    public bool CreateDatumSurface { get; set; }

    /// <summary>Explicit confirmation flag.</summary>
    public bool Confirm { get; set; }
}

/// <summary>Generic outcome DTO for CITEC creation commands.</summary>
public sealed class CitecOperationResultDto
{
    /// <summary>Whether the operation succeeded.</summary>
    public bool Success { get; set; }

    /// <summary>Created or updated object name.</summary>
    public string ObjectName { get; set; } = "";

    /// <summary>AutoCAD entity handle of the created object.</summary>
    public string Handle { get; set; } = "";

    /// <summary>Human-readable summary message.</summary>
    public string Message { get; set; } = "";

    /// <summary>Optional structured metadata.</summary>
    public Dictionary<string, object?> Details { get; set; } = new();
}
